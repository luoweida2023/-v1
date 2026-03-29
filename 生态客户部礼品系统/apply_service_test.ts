// tests/unit/services/ApplyService.test.ts
import { ApplyService } from '../../../src/services/ApplyService';
import { GiftApplication } from '../../../src/models/GiftApplication';
import { Gift } from '../../../src/models/Gift';
import { GiftStock } from '../../../src/models/GiftStock';
import { User } from '../../../src/models/User';
import { BusinessError } from '../../../src/utils/errors';

describe('ApplyService', () => {
  let applyService: ApplyService;
  let testUser: User;
  let testGift: Gift;
  let testStock: GiftStock;

  beforeEach(async () => {
    applyService = new ApplyService();

    // 创建测试数据
    testUser = await User.create({
      username: 'test_user',
      display_name: '测试用户',
      email: 'test@baidu.com',
      department: '市场部',
      role: 'employee',
      manager_id: 2,
    });

    testGift = await Gift.create({
      name: '测试礼品',
      category: '电子产品',
      unit_price: 500,
      description: '测试礼品描述',
      is_active: true,
    });

    testStock = await GiftStock.create({
      gift_id: testGift.id,
      year: new Date().getFullYear(),
      quarter: Math.ceil((new Date().getMonth() + 1) / 3),
      total_quota: 100,
      used_quota: 0,
    });
  });

  describe('createApplication', () => {
    test('应该成功创建申请并返回申请单号', async () => {
      const result = await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 1,
        recipient_company: '测试公司',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
      });

      expect(result.application_no).toMatch(/^GA\d{14}$/);
      expect(result.status).toBe('pending');
      expect(result.applicant_id).toBe(testUser.id);
      expect(result.gift_id).toBe(testGift.id);
      expect(result.total_amount).toBe(500);
    });

    test('库存不足时应该抛出错误', async () => {
      // 修改库存为0
      testStock.total_quota = 0;
      await testStock.save();

      await expect(
        applyService.createApplication({
          applicant_id: testUser.id,
          gift_id: testGift.id,
          quantity: 1,
          recipient_company: '测试公司',
          recipient_contact: '张三',
          recipient_phone: '13800138000',
          recipient_address: '北京市朝阳区测试路123号',
          application_reason: '客户拜访',
        })
      ).rejects.toThrow('礼品配额不足');
    });

    test('礼品不存在时应该抛出错误', async () => {
      await expect(
        applyService.createApplication({
          applicant_id: testUser.id,
          gift_id: 99999,
          quantity: 1,
          recipient_company: '测试公司',
          recipient_contact: '张三',
          recipient_phone: '13800138000',
          recipient_address: '北京市朝阳区测试路123号',
          application_reason: '客户拜访',
        })
      ).rejects.toThrow('礼品不存在');
    });

    test('应该正确扣减库存', async () => {
      await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 5,
        recipient_company: '测试公司',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
      });

      const updatedStock = await GiftStock.findByPk(testStock.id);
      expect(updatedStock?.used_quota).toBe(5);
    });
  });

  describe('cancelApplication', () => {
    test('应该成功取消申请并恢复库存', async () => {
      const application = await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 5,
        recipient_company: '测试公司',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
      });

      const result = await applyService.cancelApplication(
        application.id,
        testUser.id
      );

      expect(result.status).toBe('cancelled');

      const updatedStock = await GiftStock.findByPk(testStock.id);
      expect(updatedStock?.used_quota).toBe(0);
    });

    test('只能取消待审批状态的申请', async () => {
      const application = await GiftApplication.create({
        application_no: 'GA20260328000000',
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 1,
        unit_price: 500,
        total_amount: 500,
        recipient_company: '测试公司',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
        duplicate_check_key: 'test_key',
        status: 'approved',
      });

      await expect(
        applyService.cancelApplication(application.id, testUser.id)
      ).rejects.toThrow('只能取消待审批状态的申请');
    });

    test('只能取消自己的申请', async () => {
      const application = await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 1,
        recipient_company: '测试公司',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
      });

      await expect(
        applyService.cancelApplication(application.id, 99999)
      ).rejects.toThrow('只能取消自己的申请');
    });
  });

  describe('getApplicationList', () => {
    test('应该返回用户的申请列表', async () => {
      await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 1,
        recipient_company: '测试公司1',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
      });

      await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 1,
        recipient_company: '测试公司2',
        recipient_contact: '李四',
        recipient_phone: '13800138001',
        recipient_address: '北京市朝阳区测试路456号',
        application_reason: '客户拜访',
      });

      const result = await applyService.getApplicationList(testUser.id);

      expect(result.data.length).toBe(2);
      expect(result.total).toBe(2);
    });

    test('应该支持状态筛选', async () => {
      const application = await applyService.createApplication({
        applicant_id: testUser.id,
        gift_id: testGift.id,
        quantity: 1,
        recipient_company: '测试公司',
        recipient_contact: '张三',
        recipient_phone: '13800138000',
        recipient_address: '北京市朝阳区测试路123号',
        application_reason: '客户拜访',
      });

      await applyService.cancelApplication(application.id, testUser.id);

      const result = await applyService.getApplicationList(testUser.id, {
        status: 'cancelled',
      });

      expect(result.data.length).toBe(1);
      expect(result.data[0].status).toBe('cancelled');
    });
  });
});
