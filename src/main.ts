import { createApp } from "vue";
import App from "./App.vue";
import "./style.css";

// 整个程序的入口：把 Vue 根组件 App 挂到 index.html 里的 #app 节点上。
// Vue 负责「页面外壳」（标题、提示文字、布局），游戏画布由 App 内部的 Phaser 接管。
createApp(App).mount("#app");
