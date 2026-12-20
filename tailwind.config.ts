import type { Config } from "tailwindcss";

// Paleta aplikacji: granatowe neutralne (slate), niebieski główny (sky/blue/cyan/indigo)
// i pomarańczowy akcent (amber/yellow). Nadpisanie skal zmienia kolory w całym UI naraz.
const ink = {
  50: '#f5f7fa',
  100: '#edf0f5',
  200: '#dee3eb',
  300: '#c4cbd8',
  400: '#8e98ab',
  500: '#626e84',
  600: '#495468',
  700: '#343e52',
  800: '#212a3d',
  900: '#121a2e',
  950: '#0a101f',
};

const royal = {
  50: '#eff4ff',
  100: '#dce6fe',
  200: '#c0d3fe',
  300: '#94b4fc',
  400: '#618cf8',
  500: '#3d68f2',
  600: '#2a4fe0',
  700: '#223fc4',
  800: '#22379e',
  900: '#21347c',
  950: '#18214b',
};

const tangerine = {
  50: '#fff6ed',
  100: '#ffead4',
  200: '#fed2a9',
  300: '#fdb173',
  400: '#fb873b',
  500: '#f56a16',
  600: '#dc510c',
  700: '#b63d0d',
  800: '#913212',
  900: '#752b12',
  950: '#3f1307',
};

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/context/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // "Mono" w aplikacji służy do liczb i drobnych etykiet: zamiast kanciastego fontu
      // maszynowego używamy kroju interfejsu z cyframi o stałej szerokości (patrz globals.css).
      fontFamily: {
        mono: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        slate: ink,
        sky: royal,
        blue: royal,
        cyan: royal,
        indigo: royal,
        amber: tangerine,
        yellow: tangerine,
      },
    },
  },
  plugins: [],
};
export default config;
