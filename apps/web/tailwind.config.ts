import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#1f2933",
        moss: "#244f44",
        brass: "#b88934",
        coral: "#c8553d",
      },
    },
  },
  plugins: [],
};

export default config;
