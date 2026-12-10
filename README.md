# Horizon Construction

## Run the website and contact API

Requires Node.js 22.5 or later.

```powershell
npm install
npm start
```

Open `http://localhost:3000`. Contact form submissions are validated and saved to SQLite on this machine; they are not emailed. By default, the database is stored outside the website files at `%LOCALAPPDATA%\HorizonConstruction\inquiries.sqlite` on Windows. Set `CONTACT_DATABASE_PATH` to choose another database file.

Run the API tests with `npm test`.
