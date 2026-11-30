import { settings, updateSettings } from "../../settings/store";
import { Group, Row, Switch } from "../../ui/controls";
import { t } from "../../i18n";

/** Settings → Tools: whether the Note tool draws its list lines as bullets, numbers and checkboxes. Off by default. */
export function NotesSettings() {
  const s = settings.use();
  return (
    <Group id="settings-notes" title={t("Notiz")}>
      <Row icon="checklist" label={t("Listen und Checklisten")} hint={t("Zeilen, die mit „-“, „1.“ oder „[]“ und einem Leerzeichen beginnen, werden Aufzählungen, nummerierte Listen und Checklisten zum Abhaken. Die Notiz bleibt reiner Text.")}>
        <Switch label={t("Listen und Checklisten")} checked={s.noteLists === true} onChange={(noteLists) => updateSettings({ noteLists })} />
      </Row>
    </Group>
  );
}
