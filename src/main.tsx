import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { BrowserRouter } from "react-router-dom";
import { applyStoredSettings } from "./features/display/displaySettings";
import { AuthProvider } from "./features/auth";
import { AppDataProvider } from "./features/saved/AppDataProvider";

applyStoredSettings();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <AppDataProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AppDataProvider>
    </AuthProvider>
  </StrictMode>,
);
