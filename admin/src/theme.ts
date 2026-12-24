import type { ThemeConfig } from 'antd';

export const adminTheme: ThemeConfig = {
  token: {
    colorPrimary: '#e11d2e',
    colorInfo: '#e11d2e',
    borderRadius: 6,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
    colorBgLayout: '#f5f5f3',
  },
  components: {
    Layout: {
      siderBg: '#171716',
      triggerBg: '#2b2b29',
      headerBg: '#ffffff',
    },
    Menu: {
      darkItemBg: '#171716',
      darkItemSelectedBg: '#e11d2e',
    },
    Table: {
      headerBg: '#fafafa',
    },
  },
};
