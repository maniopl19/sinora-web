# بازسازی خروجی سازگار با تلویزیون

`public/app.js` و `public/styles.css` سورس هستند. سایت خروجی تولیدشده `app-compat.js` و `styles-compat.css` را بارگذاری می‌کند. پس از تغییر سورس، خروجی‌ها را نیز بازسازی و commit کنید. دستورات زیر به ابزارهای توسعه نیاز دارند؛ فایل‌های تولیدشده در مخزن قرار می‌گیرند و Altare برای اجرا به این ابزارها نیاز ندارد.

در شاخه اصلی پروژه، در محیط موقت توسعه (نه تولید) نسخه‌های زیر را نصب کنید:

```sh
npm install --no-save --no-package-lock @babel/core@7.29.21 @babel/cli@7.29.20 @babel/preset-env@7.29.20 core-js@3.52.0 regenerator-runtime@0.14.1 whatwg-fetch@3.6.20 abortcontroller-polyfill@1.7.8 url-search-params-polyfill@8.2.5 browserify@17.0.1 terser@5.51.4 postcss@8.5.35 postcss-cli@11.0.1 postcss-preset-env@11.6.3
./node_modules/.bin/babel public/app.js --config-file ./tools/babel.config.json -o tools/app-transpiled.js
./node_modules/.bin/browserify tools/compat-entry.js | ./node_modules/.bin/terser --ecma 5 -c -m -o public/app-compat.js
./node_modules/.bin/postcss public/styles.css --config ./tools/postcss.config.cjs -o public/styles-compat.css
cat tools/compat-fallback.css >> public/styles-compat.css
rm tools/app-transpiled.js
npm test
```

به‌روزرسانی polyfillها مستلزم بررسی نسخه و مجوز آنها است. `THIRD-PARTY-LICENSES` مجوز نسخه‌های فعلی را دارد.
