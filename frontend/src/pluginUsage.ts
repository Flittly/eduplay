import { listInstalledGames, listInstalledTools, reportCloudInstallations } from "./api";

const CLIENT_KEY = "eduplay.store.client-id";
let pendingSync = Promise.resolve();

export function syncPluginInstallations(token: string) {
  pendingSync = pendingSync.then(async () => {
    const cloudToken = localStorage.getItem("eduplay.cloud.token");
    if (!cloudToken) return;

    let clientId = localStorage.getItem(CLIENT_KEY);
    if (!clientId) {
      clientId = Array.from(crypto.getRandomValues(new Uint8Array(16)),
        (byte) => byte.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(CLIENT_KEY, clientId);
    }

    const [games, tools] = await Promise.all([listInstalledGames(token), listInstalledTools(token)]);
    if (cloudToken !== localStorage.getItem("eduplay.cloud.token")) return;
    await reportCloudInstallations(cloudToken, {
      clientId,
      games: games.map((game) => game.gameCode),
      tools: tools.map((tool) => tool.toolCode)
    });
  }).catch(() => {
    // An unavailable cloud service cannot block local plugin operations.
  });
}
