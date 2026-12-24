import { Alert, Card, Col, Row, Statistic, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import type { AdminDashboard } from '../api/types';

export function DashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiRequest<AdminDashboard>('/admin/dashboard'),
  });

  return (
    <section>
      <div className="admin-page-head">
        <div>
          <h1>经营概览</h1>
          <p>交易、退款、用户与内容的即时状态。</p>
        </div>
        <Typography.Text type="secondary">数据来自当前 PostgreSQL</Typography.Text>
      </div>

      {error ? <Alert type="error" showIcon message={error.message} style={{ marginBottom: 16 }} /> : null}
      {data?.pendingRefunds ? (
        <Alert
          type="warning"
          showIcon
          message={`有 ${data.pendingRefunds} 笔退款待审批`}
          description="请到退款管理处理；审批会写入审计日志并生成反向钱包流水。"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="用户" value={data?.users ?? 0} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="资源" value={data?.resources ?? 0} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="总收入（星币）" value={data?.revenue ?? 0} precision={2} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="待退款" value={data?.pendingRefunds ?? 0} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="待处理工单" value={data?.openTickets ?? 0} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="会员套餐" value={data?.membershipPlans ?? 0} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="组合包" value={data?.bundles ?? 0} /></Card></Col>
        <Col xs={12} sm={12} lg={6}><Card loading={isLoading}><Statistic title="分类" value={data?.categories ?? 0} /></Card></Col>
      </Row>

    </section>
  );
}
