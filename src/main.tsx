import { forwardRef } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import "./index.css";

// HelmetProvider forwards a ref to its child; App is a plain function
// component, so wrap it to keep React from warning about the dropped ref.
const AppWithRef = forwardRef<HTMLDivElement>(function AppWithRef() {
  return <App />;
});

createRoot(document.getElementById("root")!).render(
  <HelmetProvider>
    <AppWithRef />
  </HelmetProvider>,
);
