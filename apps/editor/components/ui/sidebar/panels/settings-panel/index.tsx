import { useScene } from "@hide-builder/core";
import { useViewer } from "@hide-builder/viewer";
import { Download, Moon, Save, Sun, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/primitives/button";
import { Switch } from "@/components/ui/primitives/switch";
import useEditor from "@/store/use-editor";
import { AudioSettingsDialog } from "./audio-settings-dialog";

const THEME_STORAGE_KEY = "editor-theme";
const LIGHT_VIEWER_BACKGROUND = "#fafafa";
const DARK_VIEWER_BACKGROUND = "#101318";

export function SettingsPanel() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const nodes = useScene((state) => state.nodes);
  const rootNodeIds = useScene((state) => state.rootNodeIds);
  const setScene = useScene((state) => state.setScene);
  const clearScene = useScene((state) => state.clearScene);
  const resetSelection = useViewer((state) => state.resetSelection);
  const exportScene = useViewer((state) => state.exportScene);
  const setPhase = useEditor((state) => state.setPhase);

  useEffect(() => {
    const root = document.documentElement;
    let storedTheme: string | null = null;
    try {
      storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      storedTheme = null;
    }
    const shouldUseDark = storedTheme ? storedTheme === "dark" : root.classList.contains("dark");

    root.classList.toggle("dark", shouldUseDark);
    root.style.colorScheme = shouldUseDark ? "dark" : "light";
    root.style.setProperty(
      "--viewer-background",
      shouldUseDark ? DARK_VIEWER_BACKGROUND : LIGHT_VIEWER_BACKGROUND,
    );
    setIsDarkMode(shouldUseDark);
  }, []);

  const handleExport = async () => {
    if (exportScene) {
      await exportScene();
    }
  };

  const handleSaveBuild = () => {
    const sceneData = { nodes, rootNodeIds };
    const json = JSON.stringify(sceneData, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const date = new Date().toISOString().split("T")[0];
    link.download = `layout_${date}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFileLoad = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.nodes && data.rootNodeIds) {
          setScene(data.nodes, data.rootNodeIds);
          resetSelection();
          setPhase("site");
        }
      } catch (err) {
        console.error("Failed to load build:", err);
      }
    };
    reader.readAsText(file);

    // Reset input so the same file can be loaded again
    e.target.value = "";
  };

  const handleResetToDefault = () => {
    clearScene();
    resetSelection();
    setPhase("site");
  };

  const handleThemeToggle = (checked: boolean) => {
    const root = document.documentElement;
    const nextTheme = checked ? "dark" : "light";

    setIsDarkMode(checked);
    root.classList.toggle("dark", checked);
    root.style.colorScheme = nextTheme;
    root.style.setProperty(
      "--viewer-background",
      checked ? DARK_VIEWER_BACKGROUND : LIGHT_VIEWER_BACKGROUND,
    );
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {}
  };

  return (
    <div className="flex flex-col gap-6 p-3">
      {/* Appearance Section */}
      <div className="space-y-2">
        <label className="font-medium text-muted-foreground text-xs uppercase">
          Appearance
        </label>

        <div className="flex items-center justify-between rounded-md border border-border bg-background/60 px-3 py-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-medium text-sm">
              {isDarkMode ? <Moon className="size-4" /> : <Sun className="size-4" />}
              {isDarkMode ? "Dark Mode" : "Light Mode"}
            </div>
            <p className="text-muted-foreground text-xs">
              Switch between dark and light mode
            </p>
          </div>
          <Switch
            aria-label="Toggle dark mode"
            checked={isDarkMode}
            onCheckedChange={handleThemeToggle}
          />
        </div>
      </div>

      {/* Export Section */}
      <div className="space-y-2">
        <label className="font-medium text-muted-foreground text-xs uppercase">
          Export
        </label>
        <Button
          className="w-full justify-start gap-2"
          onClick={handleExport}
          variant="outline"
        >
          <Download className="size-4" />
          Export 3D Model
        </Button>
      </div>

      {/* Save/Load Section */}
      <div className="space-y-2">
        <label className="font-medium text-muted-foreground text-xs uppercase">
          Save & Load
        </label>

        <Button
          className="w-full justify-start gap-2"
          onClick={handleSaveBuild}
          variant="outline"
        >
          <Save className="size-4" />
          Save Build
        </Button>

        <Button
          className="w-full justify-start gap-2"
          onClick={() => fileInputRef.current?.click()}
          variant="outline"
        >
          <Upload className="size-4" />
          Load Build
        </Button>

        <input
          accept="application/json"
          className="hidden"
          onChange={handleFileLoad}
          ref={fileInputRef}
          type="file"
        />
      </div>

      {/* Audio Section */}
      <div className="space-y-2">
        <label className="font-medium text-muted-foreground text-xs uppercase">
          Audio
        </label>
        <AudioSettingsDialog />
      </div>

      {/* Danger Zone */}
      <div className="space-y-2">
        <label className="font-medium text-destructive text-xs uppercase">
          Danger Zone
        </label>

        <Button
          className="w-full justify-start gap-2"
          onClick={handleResetToDefault}
          variant="destructive"
        >
          <Trash2 className="size-4" />
          Clear & Start New
        </Button>
      </div>
    </div>
  );
}
