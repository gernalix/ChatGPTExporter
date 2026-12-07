import { exportFromChatGptTab } from "./content-export";
import { openParentDirectoryPicker } from "./directory-picker";

type TabReply = { ok: boolean; tabId?: number; error?: string };

const root = document.createElement("div");
root.id = "chatgpt-exporter-control";
root.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
const shadow = root.attachShadow({ mode: "closed" });
const style = document.createElement("style");
style.textContent = ":host{all:initial}section{font:13px system-ui,sans-serif;color:#f7f7f7;background:#202123;border:1px solid #777;border-radius:10px;padding:10px 12px;width:230px;box-shadow:0 3px 12px #0005}strong{display:block;margin-bottom:8px}button{font:inherit;cursor:pointer;border:0;border-radius:6px;padding:6px 10px;background:#10a37f;color:white}button:disabled{opacity:.6;cursor:default}p{margin:8px 0 0;overflow-wrap:anywhere}";
const panel = document.createElement("section");
const title = document.createElement("strong");
title.textContent = "ChatGPTExporter";
const button = document.createElement("button");
button.type = "button";
button.textContent = "Start export";
const status = document.createElement("p");
status.setAttribute("role", "status");
status.textContent = "Status: ready";
panel.append(title, button, status);
shadow.append(style, panel);

if (document.body) document.body.append(root);
else document.addEventListener("DOMContentLoaded", () => document.body?.append(root), { once: true });

button.addEventListener("click", () => {
  if (button.disabled) return;
  setStatus("running", "Choose the parent archive directory…");
  // The native picker is invoked synchronously before any message or preflight await.
  openParentDirectoryPicker(async (directory) => {
    button.disabled = true;
    try {
      const reply = await messageWithTimeout({ type: "CHATGPT_EXPORTER_START" });
      if (!reply.ok || !Number.isInteger(reply.tabId)) throw new Error(reply.error ?? "ChatGPT tab registration failed.");
      const result = await exportFromChatGptTab(reply.tabId!, directory, (message) => setStatus("running", message));
      if (result.terminalState === "incomplete") throw new Error("Archive validation is incomplete. Click Start export to resume.");
      setStatus("completed", `${result.conversations} conversations across ${result.workspaces} workspace(s); ${result.terminalState}.`);
    } catch (error) {
      setStatus("error", error instanceof Error ? error.message : String(error));
    } finally {
      button.disabled = false;
    }
  }, () => setStatus("ready", "Directory selection cancelled."), (error) => setStatus("error", error instanceof Error ? error.message : String(error)));
});

void register();
document.addEventListener("visibilitychange", () => { if (!document.hidden) void register(); });
window.setInterval(() => { if (!document.hidden) void register(); }, 60_000);

async function register(): Promise<void> {
  try {
    await messageWithTimeout({ type: "CHATGPT_EXPORTER_REGISTER" });
  } catch {
    if (!button.disabled) setStatus("error", "Extension background unavailable. Reload this tab or click Start export to retry.");
  }
}

function setStatus(state: "ready" | "running" | "completed" | "error", message: string): void {
  status.textContent = `Status: ${state}${state === "ready" && message === "" ? "" : ` — ${message}`}`;
  status.dataset.state = state;
}

function messageWithTimeout(message: { type: string }): Promise<TabReply> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("Extension background did not respond within 10 seconds.")), 10_000);
    chrome.runtime.sendMessage<typeof message, TabReply>(message).then(
      (response) => { window.clearTimeout(timer); resolve(response); },
      (error) => { window.clearTimeout(timer); reject(error); },
    );
  });
}
