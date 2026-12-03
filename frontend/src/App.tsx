import { FileAddOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { Layout, Menu, Typography } from 'antd';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import QuoteFormPage from './pages/QuoteFormPage';
import QuoteListPage from './pages/QuoteListPage';

const { Header, Content, Footer } = Layout;

export default function App() {
  const { pathname } = useLocation();
  const selectedKey = pathname.startsWith('/quotes') ? '/quotes' : '/';

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
        <Typography.Title level={4} style={{ color: '#fff', margin: 0, whiteSpace: 'nowrap' }}>
          PCB 工單報價試算系統
        </Typography.Title>
        <Menu
          theme="dark"
          mode="horizontal"
          selectedKeys={[selectedKey]}
          style={{ flex: 1, minWidth: 0 }}
          items={[
            { key: '/', icon: <FileAddOutlined />, label: <Link to="/">新增報價</Link> },
            { key: '/quotes', icon: <UnorderedListOutlined />, label: <Link to="/quotes">歷史報價</Link> },
          ]}
        />
      </Header>
      <Content style={{ padding: 24, maxWidth: 1400, width: '100%', margin: '0 auto' }}>
        <Routes>
          <Route path="/" element={<QuoteFormPage />} />
          <Route path="/quotes" element={<QuoteListPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Content>
      <Footer style={{ textAlign: 'center', color: '#888' }}>
        計價與交期規則由後端統一計算 · API 文件：<a href="/docs">/docs</a>
      </Footer>
    </Layout>
  );
}
