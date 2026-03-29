// scripts/seed.ts
import { sequelize } from '../src/config/database';
import { User } from '../src/models/User';
import { Gift } from '../src/models/Gift';
import { GiftStock } from '../src/models/GiftStock';

async function seed() {
  try {
    console.log('🌱 开始初始化测试数据...');

    // 同步数据表
    await sequelize.sync({ force: true });
    console.log('✅ 数据表已重置');

    // 1. 创建用户
    const director = await User.create({
      username: 'director_zhang',
      display_name: '张总监',
      email: 'director.zhang@baidu.com',
      department: '市场部',
      role: 'director',
      manager_id: null,
    });

    const seniorManager = await User.create({
      username: 'manager_li',
      display_name: '李高经',
      email: 'manager.li@baidu.com',
      department: '市场部',
      role: 'senior_manager',
      manager_id: director.id,
    });

    const manager = await User.create({
      username: 'manager_wang',
      display_name: '王经理',
      email: 'manager.wang@baidu.com',
      department: '市场部',
      role: 'manager',
      manager_id: seniorManager.id,
    });

    const employee1 = await User.create({
      username: 'employee_zhao',
      display_name: '赵销售',
      email: 'zhao@baidu.com',
      department: '市场部',
      role: 'employee',
      manager_id: manager.id,
    });

    const employee2 = await User.create({
      username: 'employee_qian',
      display_name: '钱销售',
      email: 'qian@baidu.com',
      department: '市场部',
      role: 'employee',
      manager_id: manager.id,
    });

    const marketAdmin = await User.create({
      username: 'admin_sun',
      display_name: '孙管理员',
      email: 'admin.sun@baidu.com',
      department: '市场部',
      role: 'market_admin',
      manager_id: director.id,
    });

    console.log('✅ 用户创建完成');

    // 2. 创建礼品
    const gifts = await Gift.bulkCreate([
      {
        name: '商务电脑包',
        category: '办公用品',
        unit_price: 299,
        description: '高档商务电脑包,适合商务人士',
        image_url: 'https://example.com/laptop-bag.jpg',
        is_active: true,
      },
      {
        name: '无线蓝牙耳机',
        category: '电子产品',
        unit_price: 599,
        description: '降噪蓝牙耳机,音质清晰',
        image_url: 'https://example.com/headphone.jpg',
        is_active: true,
      },
      {
        name: '保温杯',
        category: '日用品',
        unit_price: 199,
        description: '304不锈钢保温杯,24小时保温',
        image_url: 'https://example.com/mug.jpg',
        is_active: true,
      },
      {
        name: '移动电源',
        category: '电子产品',
        unit_price: 399,
        description: '20000mAh大容量移动电源',
        image_url: 'https://example.com/powerbank.jpg',
        is_active: true,
      },
      {
        name: '商务笔记本',
        category: '办公用品',
        unit_price: 89,
        description: '精装商务笔记本,适合会议记录',
        image_url: 'https://example.com/notebook.jpg',
        is_active: true,
      },
      {
        name: '高档钢笔套装',
        category: '办公用品',
        unit_price: 1299,
        description: '进口钢笔套装,送礼佳品',
        image_url: 'https://example.com/pen-set.jpg',
        is_active: true,
      },
      {
        name: 'U盘32GB',
        category: '电子产品',
        unit_price: 159,
        description: 'USB 3.0高速U盘',
        image_url: 'https://example.com/usb.jpg',
        is_active: true,
      },
      {
        name: '鼠标垫套装',
        category: '办公用品',
        unit_price: 79,
        description: '人体工学鼠标垫+护腕',
        image_url: 'https://example.com/mousepad.jpg',
        is_active: false, // 已下架
      },
    ]);

    console.log('✅ 礼品创建完成');

    // 3. 创建库存(2026年Q1)
    const currentYear = new Date().getFullYear();
    const currentQuarter = Math.ceil((new Date().getMonth() + 1) / 3);

    for (const gift of gifts) {
      await GiftStock.create({
        gift_id: gift.id,
        year: currentYear,
        quarter: currentQuarter,
        total_quota: gift.unit_price > 1000 ? 20 : 100, // 高价礼品配额少
        used_quota: 0,
      });
    }

    console.log('✅ 库存创建完成');

    // 输出测试账号
    console.log('\n📋 测试账号信息:');
    console.log('┌────────────────────────────────────────┐');
    console.log('│ 用户名              │ 角色          │');
    console.log('├────────────────────────────────────────┤');
    console.log(`│ director_zhang      │ 总监          │`);
    console.log(`│ manager_li          │ 高级经理      │`);
    console.log(`│ manager_wang        │ 经理          │`);
    console.log(`│ employee_zhao       │ 销售员工      │`);
    console.log(`│ employee_qian       │ 销售员工      │`);
    console.log(`│ admin_sun           │ 市场管理员    │`);
    console.log('└────────────────────────────────────────┘');

    console.log('\n📦 礼品库存信息:');
    console.log(`总共创建 ${gifts.length} 个礼品`);
    console.log(`上架礼品: ${gifts.filter(g => g.is_active).length} 个`);
    console.log(`下架礼品: ${gifts.filter(g => !g.is_active).length} 个`);

    console.log('\n✅ 测试数据初始化完成!');
    process.exit(0);
  } catch (error) {
    console.error('❌ 初始化失败:', error);
    process.exit(1);
  }
}

seed();
