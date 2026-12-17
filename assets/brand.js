/**
 * Thrivebuild brand theme for Tailwind.
 *
 * This file holds no colour values. Every colour comes from the CSS variables
 * in :root at the top of assets/styles.css, so change colours there.
 * Load it straight after the Tailwind CDN script.
 */
(function () {
  const color = (name) => `rgb(var(--${name}) / <alpha-value>)`;

  tailwind.config = {
    theme: {
      extend: {
        colors: {
          brand: {
            DEFAULT: color("teal"),   // buttons, highlights, teal text on navy
            deep: color("teal-deep"), // teal text and links on light backgrounds
          },
          ink: color("navy"),         // dark sections, main text on light
          ice: color("ice"),          // light tint for pills, icons and cards
          surface: {
            DEFAULT: color("white"),
            alt: color("off-white"),
          },
          body: color("slate"),       // secondary text on light
          soft: color("slate-soft"),  // secondary text on navy
          line: {
            DEFAULT: "var(--line)",   // borders on light
            dark: color("navy-line"), // borders on navy
          },
        },
        fontFamily: {
          sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
          heading: ["Plus Jakarta Sans", "Inter", "-apple-system", "Segoe UI", "sans-serif"],
        },
        letterSpacing: {
          tight: "-0.01em",
        },
      },
    },
  };
})();
