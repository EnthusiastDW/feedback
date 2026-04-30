# 反馈 API 使用指南

## API 端点

部署后，你的 API 端点将是：
```
https://feedback-service.<你的worker名称>.workers.dev
```

或者如果你绑定了自定义域名：
```
https://your-domain.com/api/feedback
```

## 请求格式

### HTTP 方法
`POST`

### 请求头
```
Content-Type: application/json
```

### 请求体参数

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| title | string | ✅ | 反馈标题 |
| description | string | ✅ | 详细描述 |
| project | string | ✅ | 项目标识（如：focus-timer） |
| type | string | ❌ | 反馈类型：bug / feature / improvement / question / other（默认：other） |
| email | string | ❌ | 联系邮箱 |
| userAgent | string | ❌ | 用户代理信息 |

## 使用示例

### 1. cURL 示例

```bash
curl -X POST https://feedback-service.your-subdomain.workers.dev \
  -H "Content-Type: application/json" \
  -d '{
    "title": "登录页面加载缓慢",
    "description": "在移动端访问时，登录页面需要超过5秒才能完全加载",
    "project": "focus-timer",
    "type": "bug",
    "email": "user@example.com",
    "userAgent": "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)"
  }'
```

### 2. JavaScript/Fetch 示例

```javascript
async function submitFeedback() {
  const feedback = {
    title: "添加深色模式",
    description: "希望能支持深色主题，晚上使用更舒适",
    project: "focus-timer",
    type: "feature",
    email: "user@example.com"
  };

  try {
    const response = await fetch('https://feedback-service.your-subdomain.workers.dev', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(feedback)
    });

    const result = await response.json();
    
    if (response.ok) {
      console.log('提交成功！');
      console.log('Issue URL:', result.issueUrl);
      console.log('Issue Number:', result.issueNumber);
    } else {
      console.error('提交失败:', result.error);
    }
  } catch (error) {
    console.error('网络错误:', error);
  }
}

submitFeedback();
```

### 3. React 组件示例

```jsx
import { useState } from 'react';

function FeedbackForm() {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    project: 'focus-timer',
    type: 'bug',
    email: ''
  });
  const [status, setStatus] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus('submitting');

    try {
      const response = await fetch('https://feedback-service.your-subdomain.workers.dev', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...formData,
          userAgent: navigator.userAgent
        })
      });

      const result = await response.json();

      if (response.ok) {
        setStatus('success');
        // 清空表单
        setFormData({
          title: '',
          description: '',
          project: 'focus-timer',
          type: 'bug',
          email: ''
        });
      } else {
        setStatus('error');
        alert(result.error);
      }
    } catch (error) {
      setStatus('error');
      alert('提交失败，请检查网络连接');
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <h2>提交反馈</h2>
      
      <input
        type="text"
        placeholder="标题"
        value={formData.title}
        onChange={(e) => setFormData({...formData, title: e.target.value})}
        required
      />
      
      <textarea
        placeholder="详细描述"
        value={formData.description}
        onChange={(e) => setFormData({...formData, description: e.target.value})}
        required
      />
      
      <select
        value={formData.type}
        onChange={(e) => setFormData({...formData, type: e.target.value})}
      >
        <option value="bug">问题报告</option>
        <option value="feature">功能建议</option>
        <option value="improvement">改进建议</option>
        <option value="question">问题咨询</option>
        <option value="other">其他</option>
      </select>
      
      <input
        type="email"
        placeholder="邮箱（可选）"
        value={formData.email}
        onChange={(e) => setFormData({...formData, email: e.target.value})}
      />
      
      <button type="submit" disabled={status === 'submitting'}>
        {status === 'submitting' ? '提交中...' : '提交'}
      </button>
      
      {status === 'success' && <p style={{color: 'green'}}>提交成功！</p>}
      {status === 'error' && <p style={{color: 'red'}}>提交失败，请重试</p>}
    </form>
  );
}

export default FeedbackForm;
```

### 4. Python 示例

```python
import requests
import json

def submit_feedback():
    url = "https://feedback-service.your-subdomain.workers.dev"
    
    data = {
        "title": "API 响应速度慢",
        "description": "调用接口时经常超时",
        "project": "focus-timer",
        "type": "bug",
        "email": "user@example.com"
    }
    
    headers = {
        "Content-Type": "application/json"
    }
    
    response = requests.post(url, json=data, headers=headers)
    
    if response.status_code == 201:
        result = response.json()
        print(f"提交成功！Issue #{result['issueNumber']}")
        print(f"Issue URL: {result['issueUrl']}")
    else:
        print(f"提交失败: {response.json()['error']}")

submit_feedback()
```

## 响应格式

### 成功响应 (201 Created)

```json
{
  "success": true,
  "issueUrl": "https://github.com/EnthusiastDW/feedback/issues/123",
  "issueNumber": 123
}
```

### 错误响应

**400 Bad Request** - 缺少必填字段或检测到垃圾内容
```json
{
  "error": "标题和描述是必填项"
}
```

**403 Forbidden** - 来源不在白名单中
```json
{
  "error": "不允许的来源"
}
```

**413 Payload Too Large** - 请求体过大
```json
{
  "error": "请求体过大"
}
```

**429 Too Many Requests** - 超出速率限制
```json
{
  "error": "请求过于频繁，请稍后再试",
  "retryAfter": 60
}
```

**500 Internal Server Error** - 服务器错误
```json
{
  "error": "提交失败，请稍后重试",
  "details": "具体错误信息"
}
```

## 注意事项

### 1. CORS 配置
确保你的前端域名已添加到白名单中（在 `worker.js` 的 `ALLOWED_ORIGINS` 数组中）。

开发环境自动允许 `localhost`，生产环境需要手动添加域名。

### 2. 速率限制
- 每个 IP 每分钟最多 **10 次请求**
- 超出限制会返回 429 状态码
- 可以在 `worker.js` 中调整 `MAX_REQUESTS_PER_WINDOW` 参数

### 3. 请求体大小限制
- 最大 **10KB**
- 超出限制会返回 413 状态码

### 4. 垃圾内容过滤
系统会自动检测并拒绝包含以下内容的请求：
- 赌博、博彩等关键词
- 过多的 URL 链接（>3个）
- 全大写字母的文本
- 重复字符过多的文本

### 5. 项目配置
在 `worker.js` 的 `projectNames` 对象中配置你的项目映射：

```javascript
const projectNames = {
  'focus-timer': 'Focus Timer',
  'my-app': 'My Application',
  // 添加更多项目...
};
```

## 本地测试

### 1. 启动开发服务器
```bash
wrangler dev
```

### 2. 测试请求
```bash
curl -X POST http://127.0.0.1:8787 \
  -H "Content-Type: application/json" \
  -d '{
    "title": "测试反馈",
    "description": "这是一个测试",
    "project": "focus-timer",
    "type": "bug"
  }'
```

## 部署

```bash
# 设置 GitHub Token（只需要设置一次）
wrangler secret put GITHUB_TOKEN

# 部署 Worker
wrangler deploy
```

部署成功后，你会得到一个类似这样的 URL：
```
https://feedback-service.xxx.workers.dev
```

将这个 URL 用于你的前端应用中即可！
