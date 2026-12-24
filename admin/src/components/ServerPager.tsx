import { Button, Pagination, Space } from 'antd';

type ServerPagerProps = {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
};

export function ServerPager({ page, pageSize, total, onChange, onPageSizeChange }: ServerPagerProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="admin-server-pager">
      <Space wrap>
        <Button size="small" disabled={page <= 1} onClick={() => onChange(1)}>首页</Button>
        <Pagination
          size="small"
          current={page}
          pageSize={pageSize}
          total={total}
          showSizeChanger={Boolean(onPageSizeChange)}
          pageSizeOptions={['20', '50', '100']}
          showTotal={(value) => `共 ${value} 条`}
          onChange={(nextPage, nextPageSize) => {
            if (nextPageSize !== pageSize && onPageSizeChange) {
              onPageSizeChange(nextPageSize);
            } else {
              onChange(nextPage);
            }
          }}
        />
        <Button size="small" disabled={page >= pageCount} onClick={() => onChange(pageCount)}>末页</Button>
      </Space>
    </div>
  );
}
