import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { startStudioI18n } from "./studio/i18n";
import "./styles/main.scss";

startStudioI18n();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
