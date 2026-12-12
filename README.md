# Invoice Tracker - Firebase Version

Senior-friendly invoice management with real-time sync across devices.

## Features
- 👥 Customer management with unique codes (001, 002...)
- 📄 Invoice tracking with **line items** (description, qty, unit price, auto-total)
- 💰 Payment recording with auto-status updates (pending/partial/paid)
- 🏢 Partner companies with **points tracking** per customer
- 📊 Dashboard with totals (invoiced, paid, outstanding)
- 🔍 **Real-time search/filter** on all tables
- 🌙 **Dark/Light mode** with keyboard shortcut (Ctrl+Shift+D)
- ⌨️ **Keyboard shortcuts** for navigation (1-5, N, I)
- 🖨 **Print/Save PDF** invoices with professional layout
- 👁 **Live invoice preview** before saving
- 📥 CSV export (customers, invoices, payments)
- 📦 Full JSON backup/restore
- 🔐 Firebase Auth (email/password)
- ☁️ Firestore real-time database
- 🌐 Firebase Hosting (HTTPS, global CDN)
- 📱 Works on any device with internet
- ♿ Large fonts (18px), high contrast, senior-friendly UI

## Quick Start

### 1. Prerequisites
- Firebase project created at [console.firebase.google.com](https://console.firebase.google.com)
- Authentication → Email/Password enabled
- Firestore Database created (start in test mode)
- Node.js 18+ installed

### 2. Configure
Edit `public/firebase-config.js` with your Firebase config:
```javascript
window.firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

### 3. Install & Run Locally
```bash
npm install
firebase login
firebase use --add  # Select your project
npm run serve       # Local preview at http://localhost:5000
```

### 4. Deploy
```bash
npm run deploy
```

Your app will be live at: `https://YOUR_PROJECT_ID.web.app`

## GitHub Actions Auto-Deploy

1. Push this repo to GitHub
2. In GitHub repo settings → Secrets → Actions, add:
   - `FIREBASE_SERVICE_ACCOUNT`: JSON from Firebase Console → Project Settings → Service Accounts → Generate New Private Key
   - `FIREBASE_PROJECT_ID`: Your Firebase project ID
3. Push to main → auto-deploys!

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `1` | Dashboard |
| `2` | Customers |
| `3` | All Invoices |
| `4` | Export |
| `5` | Settings |
| `N` | New Customer (on Customers view) |
| `I` | New Invoice (on Invoices/Customers view) |
| `Ctrl+Shift+D` | Toggle Dark Mode |
| `Escape` | Close any modal |

## Data Structure (Firestore)

```
users/{uid}/
  customers/{customerId}
    - code: "001"
    - name: "Acme Corp"
    - phone: "+1 555-1234"
    - email: "billing@acme.com"
    - companies: [{name: "Partner Inc", points: 150}]
    - createdAt, updatedAt
    
  invoices/{invoiceId}
    - customerId: "abc123"
    - invoiceNumber: "INV-001"
    - date: "2024-01-15"
    - dueDate: "2024-02-15"
    - amount: 5000.00
    - notes: "Consulting services"
    - items: [{description: "Consulting", quantity: 10, unitPrice: 500}]
    - createdAt, updatedAt
    
  payments/{paymentId}
    - invoiceId: "inv123"
    - amount: 2000.00
    - date: "2024-01-20"
    - method: "bank_transfer"
    - reference: "TXN-456"
    - notes: ""
    - createdAt
    
  settings/company
    - companyName, companyAddress, companyPhone, companyEmail
```

## Security Rules

Users can only access their own data (enforced by `firestore.rules`):
```
match /users/{userId}/{document=**} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
}
```

## Default Login

First user to register becomes the admin. Share the URL with your team - they can create their own accounts.

## Costs

**Free tier covers this easily:**
- Authentication: 50K MAU free
- Firestore: 1GB storage, 50K reads/day, 20K writes/day
- Hosting: 10GB storage, 360MB/day transfer

For 2-3 users with moderate usage: **$0/month**.

## Customization

- All CSS uses CSS variables in `index.html` - modify colors, fonts, sizes in `:root` and `[data-theme="dark"]`
- Add fields to forms in `index.html` and update `app.js` save functions
- Firestore indexes in `firestore.indexes.json`

## Libraries Used (CDN)

- Firebase SDK 10.12.2 (compat)
- jsPDF 2.5.1 + autoTable 3.8.1 (for PDF generation)

## Support

Built for simplicity. No build step, no bundler, no framework - just vanilla JS + Firebase SDK.