import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

async function initialZip(): Promise<string> {
  try {
    return (await (await fetch("/config.json")).json()).zip;
  } catch {
    return "80302";
  }
}

const root = createRoot(document.getElementById("root")!);
initialZip().then((zip) =>
  root.render(
    <StrictMode>
      <App initialZip={zip} />
    </StrictMode>,
  ),
);
