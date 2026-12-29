import { createTheme } from "@mui/material/styles";

// Same look as the settings window (src/settings.html). The slots of the ship
// themes belong to the deck and do not apply here.
export default createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#58c4e8", contrastText: "#06222e" },
    error: { main: "#ff9d8a" },
    success: { main: "#8fe0a8" },
    background: { default: "#0b1218", paper: "#101c24" },
    text: { primary: "#d6e6ee", secondary: "#93aab6" },
    divider: "#2a3f4b",
  },
  typography: { fontFamily: '"Segoe UI", sans-serif', button: { textTransform: "none" } },
});
