"use client";
import { createTheme } from "@mui/material/styles";

const theme = createTheme({
  palette: {
    primary: { main: "#0B6E69", dark: "#07514D", contrastText: "#fff" },
    error: { main: "#B8322A" },
    text: { primary: "#0F1B2D", secondary: "#3C4A5E" },
    background: { default: "#F2F5F9", paper: "#FFFFFF" },
    divider: "#D5DCE6",
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: '"IBM Plex Sans", system-ui, sans-serif',
    h1: { fontFamily: '"Newsreader Variable", Georgia, serif' },
    h2: { fontFamily: '"Newsreader Variable", Georgia, serif' },
    h3: { fontFamily: '"Newsreader Variable", Georgia, serif' },
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiPaper: { defaultProps: { elevation: 0 } },
  },
});
export default theme;
