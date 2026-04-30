export default {
  async fetch(request, env) {
    // 处理 CORS 预检请求
    if (request.method === 'OPTIONS') {
      return handleCORS();
    }

    // 只允许 POST 请求
    if (request.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { 
          status: 405,
          headers: { 
            'Content-Type': 'application/json',
            ...corsHeaders()
          }
        }
      );
    }

    try {
      const body = await request.json();
      
      // 验证必要字段
      if (!body.title || !body.description) {
        return new Response(
          JSON.stringify({ error: '标题和描述是必填项' }),
          { 
            status: 400,
            headers: { 
              'Content-Type': 'application/json',
              ...corsHeaders()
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
              ...corsHeaders()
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
              ...corsHeaders()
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
            ...corsHeaders()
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
            ...corsHeaders()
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
    other: '其他'
  };

  // 项目名称映射（用于显示）
  const projectNames = {
    'focus-timer': 'Focus Timer',
    'project-a': 'Project A',
    'project-b': 'Project B',
  };

  const projectName = projectNames[feedback.project] || feedback.project;
  const typeLabel = typeLabels[feedback.type] || '反馈';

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
      feedback.type || 'feedback',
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
 * 简单的垃圾内容检测
 */
function isSpam(feedback) {
  const spamKeywords = [
    'casino', 'viagra', 'bitcoin', 'crypto', 
    ' earn money', 'click here', 'free money'
  ];
  
  const text = `${feedback.title} ${feedback.description}`.toLowerCase();
  
  return spamKeywords.some(keyword => text.includes(keyword));
}

/**
 * CORS 响应头
 */
function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

/**
 * 处理 CORS 预检请求
 */
function handleCORS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(),
  });
}
