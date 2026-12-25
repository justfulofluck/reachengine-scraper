import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Theme = "dark";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyDarkTheme(): void {
  document.documentElement.classList.add("dark");
  localStorage.setItem("theme", "dark");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme] = useState<Theme>(() => {
    applyDarkTheme();
    return "dark";
  });

  const setTheme = useCallback((_t: Theme) => {
    applyDarkTheme();
  }, []);
  const toggle = useCallback(() => {
    applyDarkTheme();
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggle }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
