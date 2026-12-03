import { App as AntApp, ConfigProvider } from 'antd';
import zhTW from 'antd/locale/zh_TW';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { OptionsProvider } from './hooks/useOptions';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider locale={zhTW}>
      <AntApp>
        <OptionsProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </OptionsProvider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
);
