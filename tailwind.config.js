/** @type {import('tailwindcss').Config} */
module.exports = {
  // No web, o NativeWind com darkMode "media" lança erro ao tentar definir o
  // esquema de cores. Nenhuma tela usa "dark:", entao "class" nao muda nada.
  darkMode: "class",
  // NOTE: Update this to include the paths to all files that contain Nativewind classes.
  content: ["./src/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {},
  },
  plugins: [],
};
