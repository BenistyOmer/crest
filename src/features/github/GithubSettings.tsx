import { useState } from "react";
import { settings, updateSettings } from "../../settings/store";
import { Button, Group, Row, TextField } from "../../ui/controls";
import { t } from "../../i18n";
import { SecretRow } from "../settings/SettingsView";
import { github, refreshGithub } from "./store";

/** Settings → Connections → GitHub: the username, and an optional token for the API. */
export function GithubSettings() {
  const { user: saved, repo: savedRepo } = settings.use().github;
  const rejected = github.use().error === "token-rejected";
  const [user, setUser] = useState(saved);
  // Pasting a profile URL works too: only the name is kept.
  const clean = user.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
  const save = () => updateSettings((s) => ({ github: { ...s.github, user: clean } }));
  const [repo, setRepo] = useState(savedRepo);
  // A pasted repo URL works too: only owner/name is kept.
  const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, "").split("/").slice(0, 2).join("/").replace(/\.git$/i, "");
  const saveRepo = () => updateSettings((s) => ({ github: { ...s.github, repo: cleanRepo } }));
  return (
    <Group title="GitHub" id="settings-github">
      <Row icon="person" label={t("Nutzername")} hint={t("Liest die öffentliche Beitragsseite, einmal pro Stunde")}>
        <div className="flex items-center gap-1.5">
          <TextField value={user} onChange={setUser} onSubmit={save} placeholder="octocat" width="w-40" />
          {clean !== saved && <Button onClick={save}>{t("Sichern")}</Button>}
        </div>
      </Row>
      <Row icon="folder" label={t("Repository für die Übersicht")} hint={t("Für die Version Übersicht des GitHub-Widgets: Sterne, Pull Requests und Issues. Leer: alle deine Repositorys")}>
        <div className="flex items-center gap-1.5">
          <TextField value={repo} onChange={setRepo} onSubmit={saveRepo} placeholder={t("Alle deine Repositorys")} width="w-40" />
          {cleanRepo !== savedRepo && <Button onClick={saveRepo}>{t("Sichern")}</Button>}
        </div>
      </Row>
      <SecretRow
        name="github.token"
        icon="key"
        label={t("Token (optional)")}
        hint={
          rejected
            ? t("GitHub hat diesen Token abgelehnt: ersetzen oder löschen")
            : t("Nur falls die Seite nicht lesbar ist: ein Token ohne Rechte reicht, gelesen wird über die GraphQL-API")
        }
        onSaved={() => void refreshGithub(true)}
      />
    </Group>
  );
}
