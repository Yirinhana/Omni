/// <reference types="vite/client" />

// 让 TypeScript 认识 .vue 文件的导入（否则 `import App from './App.vue'` 会报错）。
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>;
  export default component;
}
