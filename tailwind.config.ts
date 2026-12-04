import type { Config } from 'tailwindcss'

const brandScale = {
  50: 'rgb(var(--color-brand-50) / <alpha-value>)',
  100: 'rgb(var(--color-brand-100) / <alpha-value>)',
  200: 'rgb(var(--color-brand-200) / <alpha-value>)',
  300: 'rgb(var(--color-brand-300) / <alpha-value>)',
  400: 'rgb(var(--color-brand-400) / <alpha-value>)',
  500: 'rgb(var(--color-brand-500) / <alpha-value>)',
  600: 'rgb(var(--color-brand-600) / <alpha-value>)',
  700: 'rgb(var(--color-brand-700) / <alpha-value>)',
  800: 'rgb(var(--color-brand-800) / <alpha-value>)',
  900: 'rgb(var(--color-brand-900) / <alpha-value>)',
  950: 'rgb(var(--color-brand-950) / <alpha-value>)',
}

const grayScale = {
  50: 'rgb(var(--color-gray-50) / <alpha-value>)',
  100: 'rgb(var(--color-gray-100) / <alpha-value>)',
  200: 'rgb(var(--color-gray-200) / <alpha-value>)',
  300: 'rgb(var(--color-gray-300) / <alpha-value>)',
  400: 'rgb(var(--color-gray-400) / <alpha-value>)',
  500: 'rgb(var(--color-gray-500) / <alpha-value>)',
  600: 'rgb(var(--color-gray-600) / <alpha-value>)',
  700: 'rgb(var(--color-gray-700) / <alpha-value>)',
  800: 'rgb(var(--color-gray-800) / <alpha-value>)',
  900: 'rgb(var(--color-gray-900) / <alpha-value>)',
  950: 'rgb(var(--color-gray-950) / <alpha-value>)',
}

const redVioletScale = {
  50: 'rgb(var(--color-red-violet-50) / <alpha-value>)',
  100: 'rgb(var(--color-red-violet-100) / <alpha-value>)',
  200: 'rgb(var(--color-red-violet-200) / <alpha-value>)',
  300: 'rgb(var(--color-red-violet-300) / <alpha-value>)',
  400: 'rgb(var(--color-red-violet-400) / <alpha-value>)',
  500: 'rgb(var(--color-red-violet-500) / <alpha-value>)',
  600: 'rgb(var(--color-red-violet-600) / <alpha-value>)',
  700: 'rgb(var(--color-red-violet-700) / <alpha-value>)',
  800: 'rgb(var(--color-red-violet-800) / <alpha-value>)',
  900: 'rgb(var(--color-red-violet-900) / <alpha-value>)',
  950: 'rgb(var(--color-red-violet-950) / <alpha-value>)',
}

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: 'var(--color-brand)', ...brandScale },
        gray: grayScale,
        slate: grayScale,
        violet: brandScale,
        blue: brandScale,
        indigo: brandScale,
        purple: brandScale,
        sky: brandScale,
        pink: redVioletScale,
        fuchsia: redVioletScale,
        'deep-purple': '#570861',
        'purple-heart': '#682bd7',
        portage: '#a37cf0',
        'red-violet': '#bd2e95',
        'pearl-bush': '#e6ddd6',
        schooner: '#918983',
        ink: '#010101',
      },
    },
  },
  plugins: [],
} satisfies Config
