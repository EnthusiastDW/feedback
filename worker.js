// 速率限制配置 - 使用内存存储
const RATE_LIMIT_WINDOW = 60 * 1000; // 1分钟窗口（毫秒）
const MAX_REQUESTS_PER_WINDOW = 10; // 每个IP每分钟最多10次请求
const MAX_BODY_SIZE = 10 * 1024; // 最大请求体大小 10KB

// 允许的域名白名单（生产环境应该配置具体域名）
const ALLOWED_ORIGINS = [
  // 添加你的生产域名，例如：
  'https://feedback.dengwei.site'
];

// 内存中的速率限制存储 { ip: { count: number, windowStart: number } }
const rateLimitStore = new Map();

export default {
  async fetch(request, env) {
    // 清理过期的速率限制记录（在每次请求时检查）
    cleanupRateLimitStore();
    
    // 检查来源是否在白名单中（开发环境允许 localhost）
    const origin = request.headers.get('Origin');
    const isAllowedOrigin = !origin || 
      ALLOWED_ORIGINS.includes(origin) || 
      origin.startsWith('http://localhost:') ||
      origin.startsWith('https://localhost:');
    
    if (!isAllowedOrigin) {
      return new Response(
        JSON.stringify({ error: '不允许的来源' }),
        { 
          status: 403,
          headers: { 
            'Content-Type': 'application/json',
            ...corsHeaders(origin)
          }
        }
      );
    }

    // 处理 CORS 预检请求
    if (request.method === 'OPTIONS') {
      return handleCORS(origin);
    }

    // 只允许 POST 请求
    if (request.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { 
          status: 405,
          headers: { 
            'Content-Type': 'application/json',
            ...corsHeaders(origin)
          }
        }
      );
    }

    try {
      // 检查请求体大小
      const contentLength = parseInt(request.headers.get('content-length') || '0');
      if (contentLength > MAX_BODY_SIZE) {
        return new Response(
          JSON.stringify({ error: '请求体过大' }),
          { 
            status: 413,
            headers: { 
              'Content-Type': 'application/json',
              ...corsHeaders(origin)
            }
          }
        );
      }

      const body = await request.json();
      
      // 速率限制检查 - 获取客户端IP
      const clientIP = request.headers.get('CF-Connecting-IP') || 
                      request.headers.get('X-Forwarded-For') || 
                      'unknown';
      
      if (!checkRateLimit(clientIP)) {
        return new Response(
          JSON.stringify({ 
            error: '请求过于频繁，请稍后再试',
            retryAfter: Math.ceil(RATE_LIMIT_WINDOW / 1000)
          }),
          { 
            status: 429,
            headers: { 
              'Content-Type': 'application/json',
              'Retry-After': String(Math.ceil(RATE_LIMIT_WINDOW / 1000)),
              ...corsHeaders(origin)
            }
          }
        );
      }
      
      // 验证必要字段
      if (!body.title || !body.description) {
        return new Response(
          JSON.stringify({ error: '标题和描述是必填项' }),
          { 
            status: 400,
            headers: { 
              'Content-Type': 'application/json',
              ...corsHeaders(origin)
            }
          }
        );
      }

      // 验证项目标识
      if (!body.project) {
        return new Response(
          JSON.stringify({ error: '缺少项目标识' }),
          { 
            status: 400,
            headers: { 
              'Content-Type': 'application/json',
              ...corsHeaders(origin)
            }
          }
        );
      }

      // 简单的垃圾过滤
      if (isSpam(body)) {
        return new Response(
          JSON.stringify({ error: '检测到垃圾内容' }),
          { 
            status: 400,
            headers: { 
              'Content-Type': 'application/json',
              ...corsHeaders(origin)
            }
          }
        );
      }

      // 提交到 GitHub Issues
      const githubResponse = await submitToGitHub(body, env);
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          issueUrl: githubResponse.html_url,
          issueNumber: githubResponse.number 
        }),
        {
          status: 201,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders(origin)
          }
        }
      );

    } catch (error) {
      console.error('Error processing feedback:', error);
      return new Response(
        JSON.stringify({ 
          error: '提交失败，请稍后重试',
          details: error.message 
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders(origin)
          }
        }
      );
    }
  }
};

/**
 * 提交反馈到 GitHub Issues
 */
async function submitToGitHub(feedback, env) {
  const typeLabels = {
    bug: '问题报告',
    feature: '功能建议',
    improvement: '改进建议',
    question: '问题咨询',
    other: '其他'
  };

  // 项目名称映射（用于显示）
  const projectNames = {
    'focus-timer': 'Focus Timer',
    // 在这里添加更多项目映射
  };

  const projectName = projectNames[feedback.project] || feedback.project;
  const feedbackType = feedback.type || 'other';
  const typeLabel = typeLabels[feedbackType] || '反馈';

  const issueData = {
    title: `[${projectName}] [${typeLabel}] ${feedback.title}`,
    body: `## 反馈信息

**项目**: ${projectName} (\`${feedback.project}\`)
**类型**: ${typeLabel}
**邮箱**: ${feedback.email || '未提供'}
**提交时间**: ${new Date().toLocaleString('zh-CN')}
**用户代理**: ${feedback.userAgent || '未知'}

## 详细描述

${feedback.description}

---
*此问题由 ${projectName} 应用通过 API 自动提交*
`,
    labels: [
      feedbackType,
      `project:${feedback.project}`,
      'from-app'
    ],
  };

  const response = await fetch(
    `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/issues`,
    {
      method: 'POST',
      headers: {
        'Authorization': `token ${env.GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json',
        'User-Agent': 'Feedback-Service-Bot',
      },
      body: JSON.stringify(issueData),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GitHub API error: ${response.status} - ${errorText}`);
  }

  return response.json();
}

/**
 * 增强的垃圾内容检测
 */
function isSpam(feedback) {
  const spamKeywords = [
    // 英文垃圾关键词
    'casino', 'viagra', 'bitcoin', 'crypto', 
    'earn money', 'click here', 'free money',
    'make money fast', 'work from home',
    'weight loss', 'pills', 'supplement',
    // 中文垃圾关键词
    '赌博', '博彩', '彩票', '刷单',
    '兼职赚钱', '日赚千元', '快速致富',
    '加微信', '加QQ', '联系方式'
  ];
  
  const text = `${feedback.title} ${feedback.description}`.toLowerCase();
  
  // 检查是否包含垃圾关键词
  if (spamKeywords.some(keyword => text.includes(keyword))) {
    return true;
  }
  
  // 检查是否有过多的URL链接（超过3个）
  const urlPattern = /(https?:\/\/[^\s]+)/gi;
  const urls = text.match(urlPattern);
  if (urls && urls.length > 3) {
    return true;
  }
  
  // 检查是否全部是大写字母（可能是垃圾广告）
  const alphaChars = text.replace(/[^a-zA-Z]/g, '');
  if (alphaChars.length > 20 && alphaChars === alphaChars.toUpperCase()) {
    return true;
  }
  
  // 检查重复字符过多（如 "aaaaabbbbb"）
  const repeatedPattern = /(.)\1{10,}/;
  if (repeatedPattern.test(text)) {
    return true;
  }
  
  return false;
}

/**
 * CORS 响应头
 */
function corsHeaders(origin) {
  // 如果提供了origin且在白名单中，则返回该origin，否则返回第一个允许的origin
  const allowOrigin = origin && ALLOWED_ORIGINS.includes(origin) 
    ? origin 
    : (ALLOWED_ORIGINS[0] || '*');
  
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400', // 预检请求缓存24小时
  };
}

/**
 * 处理 CORS 预检请求
 */
function handleCORS(origin) {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(origin),
  });
}

/**
 * 检查速率限制
 * @param {string} ip - 客户端IP地址
 * @returns {boolean} - 是否允许请求
 */
function checkRateLimit(ip) {
  const now = Date.now();
  let record = rateLimitStore.get(ip);
  
  // 如果没有记录或窗口已过期，创建新记录
  if (!record || (now - record.windowStart) > RATE_LIMIT_WINDOW) {
    record = { count: 1, windowStart: now };
    rateLimitStore.set(ip, record);
    return true;
  }
  
  // 在窗口期内，增加计数
  record.count++;
  
  // 检查是否超过限制
  if (record.count > MAX_REQUESTS_PER_WINDOW) {
    return false;
  }
  
  return true;
}

/**
 * 清理过期的速率限制记录
 */
function cleanupRateLimitStore() {
  const now = Date.now();
  for (const [ip, data] of rateLimitStore.entries()) {
    if (now - data.windowStart > RATE_LIMIT_WINDOW) {
      rateLimitStore.delete(ip);
    }
  }
}
