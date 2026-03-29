# 礼品管理系统 - 完整部署指南

## 📌 项目概述

这是一个基于 Node.js + TypeScript + Sequelize 的礼品申请管理系统,支持:
- 礼品申请与审批流程
- 多级审批路由
- 规则引擎自动检测
- 库存管理
- 顺丰仓集成

---

## 🚀 快速开始

### 1️⃣ 环境准备

**必需软件:**
- Node.js >= 16.x
- MySQL >= 5.7
- Redis >= 6.x
- Git

**检查安装:**
```bash
node -v    # 应该 >= 16
npm -v     # 应该 >= 7
mysql --version
redis-cli ping  # 应返回 PONG
```

### 2️⃣ 项目初始化

```bash
# 克隆项目
git clone <your-repo-url>
cd gift-system-backend

# 安装依赖
npm install

# 复制环境变量模板
cp .env.example .env
```

### 3️⃣ 配置环境变量

编辑 `.env` 文件:

```bash
# 数据库配置
DB_HOST=localhost
DB_PORT=3306
DB_NAME=gift_system
DB_USER=root
DB_PASS=your_password

# Redis 配置
REDIS_HOST=localhost
REDIS_PORT=6379

# JWT 密钥
JWT_SECRET=your_super_secret_key_change_in_production

# UUAP 配置
UUAP_CLIENT_ID=your_client_id
UUAP_CLIENT_SECRET=your_client_secret
UUAP_AUTH_URL=https://uuap.baidu.com

# 顺丰仓 API
SF_API_URL=https://sf-warehouse-api.baidu.com
SF_API_TOKEN=your_sf_token

# 如流 API
RULIU_API_URL=https://ruliu-api.baidu.com
RULIU_API_TOKEN=your_ruliu_token

# 前端地址(用于审批通知链接)
FRONTEND_URL=http://localhost:8080

# 环境
NODE_ENV=development
PORT=3000
```

### 4️⃣ 创建数据库

```bash
mysql -u root -p
```

```sql
CREATE DATABASE gift_system CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON gift_system.* TO 'your_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

### 5️⃣ 启动开发服务器

```bash
# 开发模式(热重载)
npm run dev

# 生产模式
npm run build
npm start
```

访问 `http://localhost:3000/health` 检查服务状态。

---

## 🧪 运行测试

```bash
# 运行所有测试
npm test

# 监听模式(开发推荐)
npm run test:watch

# 生成覆盖率报告
npm test -- --coverage

# 运行单个测试文件
npm test -- tests/unit/services/ApplyService.test.ts
```

---

## 📁 项目结构

```
gift-system-backend/
├── src/
│   ├── config/
│   │   ├── database.ts           # 数据库配置
│   │   └── redis.ts              # Redis配置
│   ├── models/
│   │   ├── User.ts               # 用户模型
│   │   ├── Gift.ts               # 礼品模型
│   │   ├── GiftStock.ts          # 库存模型
│   │   ├── GiftApplication.ts    # 申请模型
│   │   └── ApprovalFlow.ts       # 审批流模型
│   ├── services/
│   │   ├── AuthService.ts        # 认证服务
│   │   ├── RuleEngine.ts         # 规则引擎
│   │   ├── ApplyService.ts       # ✅ 申请服务
│   │   └── ApprovalService.ts    # ✅ 审批服务
│   ├── routes/
│   │   ├── auth.ts               # 认证路由
│   │   ├── apply.ts              # ✅ 申请路由
│   │   ├── approve.ts            # ✅ 审批路由
│   │   └── gifts.ts              # ✅ 礼品路由
│   ├── middlewares/
│   │   ├── authMiddleware.ts     # JWT认证
│   │   └── errorHandler.ts       # 错误处理
│   ├── utils/
│   │   └── errors.ts             # 自定义错误类
│   └── index.ts                  # ✅ 入口文件
├── tests/
│   └── unit/
│       └── services/
│           └── ApplyService.test.ts  # ✅ 测试文件
├── .env                          # 环境变量
├── .env.example                  # 环境变量模板
├── package.json                  # 依赖配置
├── tsconfig.json                 # TS配置
└── jest.config.js                # Jest配置
```

---

## 🔌 API 接口文档

### 认证接口

#### POST /api/auth/login
UUAP 登录

**请求:**
```json
{
  "code": "uuap_auth_code"
}
```

**响应:**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "user": {
      "id": 1,
      "username": "zhangsan",
      "display_name": "张三",
      "role": "employee"
    }
  }
}
```

---

### 申请接口

#### POST /api/apply/create
创建申请

**Headers:**
```
Authorization: Bearer <token>
```

**请求:**
```json
{
  "gift_id": 1,
  "quantity": 2,
  "recipient_company": "测试公司",
  "recipient_contact": "李四",
  "recipient_phone": "13800138000",
  "recipient_address": "北京市朝阳区xxx",
  "application_reason": "客户拜访",
  "customer_level": "A",
  "is_complaint": false
}
```

**响应:**
```json
{
  "success": true,
  "message": "申请创建成功",
  "data": {
    "id": 1,
    "application_no": "GA20260328153045",
    "status": "pending",
    "total_amount": 1000
  }
}
```

#### GET /api/apply/list
我的申请列表

**查询参数:**
- `status` - 状态筛选(pending/approved/rejected/cancelled)
- `page` - 页码(默认1)
- `pageSize` - 每页数量(默认20)

#### GET /api/apply/:id
申请详情

#### PUT /api/apply/:id/cancel
取消申请

#### POST /api/apply/check-rules
规则预检测

---

### 审批接口

#### GET /api/approve/pending
待审批列表

#### POST /api/approve/:id/approve
审批通过

**请求:**
```json
{
  "comment": "同意"
}
```

#### POST /api/approve/:id/reject
审批驳回

**请求:**
```json
{
  "comment": "客户级别不符合要求"
}
```

#### GET /api/approve/history
审批历史

---

### 礼品接口

#### GET /api/gifts/list
礼品列表(所有人可见)

**查询参数:**
- `category` - 类别筛选
- `is_active` - 是否上架
- `page` - 页码
- `pageSize` - 每页数量

#### POST /api/gifts/create
创建礼品(仅市场管理员)

**请求:**
```json
{
  "name": "商务电脑包",
  "category": "办公用品",
  "unit_price": 299,
  "description": "高档商务电脑包",
  "image_url": "https://...",
  "is_active": true
}
```

#### PUT /api/gifts/:id
更新礼品(仅市场管理员)

#### POST /api/gifts/:id/stock
设置库存(仅市场管理员)

**请求:**
```json
{
  "year": 2026,
  "quarter": 1,
  "total_quota": 100
}
```

---

## 🔑 业务逻辑说明

### 审批流路由决策

```
1. 判断是否需要特批(needsSpecialApproval)
   - 重复申请 → 需要特批
   - 金额 < 6000 且非投诉组 → 需要特批
   - 非百度客户 → 需要特批

2. 如果需要特批:
   Level 1: 直属经理
   Level 2: 高级经理
   Level 3: 总监
   抄送: 市场部 + 服务部

3. 如果不需要特批:
   Level 1: 直属经理
```

### 重复检测机制

```typescript
输入: 
  公司名 = "北京测试公司"
  手机 = "13800138000"
  地址 = "北京市朝阳区xxx"

处理:
  拼接 → "北京测试公司_13800138000_北京市朝阳区xxx"
  标准化 → 小写 + 去空格
  MD5 → "a1b2c3d4e5f6..."

存储到 duplicate_check_key 字段
```

---

## 🐛 常见问题

### Q1: 数据库连接失败

```bash
# 检查MySQL状态
sudo systemctl status mysql

# 检查配置
cat .env | grep DB_

# 测试连接
mysql -h localhost -u root -p gift_system
```

### Q2: Redis 连接失败

```bash
# 检查Redis状态
redis-cli ping

# 启动Redis
redis-server

# 后台运行
redis-server --daemonize yes
```

### Q3: TypeScript 编译错误

```bash
# 清理缓存
rm -rf dist node_modules package-lock.json

# 重新安装
npm install

# 编译
npm run build
```

### Q4: 测试失败

```bash
# 确保测试数据库存在
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS gift_system_test;"

# 设置测试环境变量
export NODE_ENV=test

# 运行测试
npm test
```

---

## 📊 性能优化建议

1. **数据库索引**
   - `gift_id` + `year` + `quarter` (GiftStock表)
   - `duplicate_check_key` (GiftApplication表)
   - `applicant_id` + `status` (GiftApplication表)

2. **Redis 缓存**
   - 礼品列表缓存(5分钟)
   - 用户信息缓存(10分钟)
   - 审批链路缓存(永久,手动失效)

3. **连接池配置**
   ```javascript
   // src/config/database.ts
   pool: {
     max: 20,      // 生产环境
     min: 5,
     acquire: 30000,
     idle: 10000
   }
   ```

---

## 🔒 安全建议

1. **生产环境必须修改:**
   - `JWT_SECRET` - 使用强随机密钥
   - 数据库密码
   - API Token

2. **启用 HTTPS**
3. **配置防火墙规则**
4. **定期备份数据库**
5. **日志审计**

---

## 📞 联系方式

- **技术负责人**: [您的名字]
- **项目仓库**: [Git仓库地址]
- **文档地址**: [Confluence/飞书文档]

---

## 下一步计划

- [ ] 前端开发(React + Ant Design)
- [ ] 定时任务(季度配额清零)
- [ ] 数据报表
- [ ] 移动端适配

---

*最后更新: 2026-03-28*
