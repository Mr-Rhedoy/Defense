# Smart-Agro — সম্পূর্ণ Setup Guide (বাংলা)

এই project-এ আগের livestock management workflow বজায় রেখে Admin Dashboard, Gmail verification, email OTP password reset, automatic farm alert email, Subscription page এবং Gemini AI assistant যুক্ত করা হয়েছে।

## 1. কীভাবে চালু করবেন

1. ZIP Extract করে `Smart Agro - Copy` folder VS Code-এ Open করুন।
2. Node.js 18 বা তার পরের version install করুন।
3. Windows Terminal/PowerShell-এ Root folder থেকে চালান: `copy .env.example .env`। (অথবা `.env.example` copy করে নাম `.env` দিন।)
4. `.env`-এ `JWT_SECRET`-এর জায়গায় নিজের random secret বসান। Secret তৈরি করতে চালান:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

আউটপুটটি কপি করে `JWT_SECRET=`-এর পরে বসান। Main Admin-এর username ও password sample-এ আগে থেকেই দেওয়া আছে। Gmail ও Gemini ব্যবহার করতে তাদের নিজস্ব keys-ও `.env`-এ বসান।
5. Terminal-এ চালান:

```bash
npm install
npm start
```

6. Browser-এ খুলুন `http://localhost:5000`।

`npm install` নতুন dependency install করবে এবং lockfile-এর সঙ্গে package মিলিয়ে নেবে। `node_modules` ZIP-এ রাখা হয়নি; এটি আপনার কম্পিউটারে তৈরি হবে।

## 2. Main Admin Login

প্রথমবার server চালু হলে Main Admin account তৈরি বা migrate হবে। Default credentials:

- Username: `Rhedoy`
- Password: `14113111`

Login page-এ `Admin` নির্বাচন করে এই credentials ব্যবহার করুন। প্রথম successful setup-এর পর password `data.json`-এ bcrypt hash হিসেবে থাকে; প্রতিবার server restart-এ password reset হয় না।

**নিরাপত্তা:** project public server-এ deploy করার আগে `.env`-এর Main Admin password পরিবর্তন করে first run করুন এবং শক্তিশালী `JWT_SECRET` ব্যবহার করুন।

Main Admin Dashboard থেকে নতুন Admin তৈরি করা যায়। Main Admin অন্য Admin activate/deactivate করতে পারে। অন্য Admin কেবল User account পরিচালনা করতে পারে।

## 3. Gmail SMTP, OTP ও Alert Email সেটআপ

একটি Sender Gmail account ব্যবহার করুন। Google Account-এ 2-Step Verification চালু করে App Password তৈরি করুন। এরপর `.env`-এ বসান:

```env
GMAIL_USER=your-sender@gmail.com
GMAIL_APP_PASSWORD=your-16-character-app-password
MAIL_FROM_NAME=Smart-Agro
```

সাধারণ Gmail password দেবেন না—শুধু Google App Password ব্যবহার করবেন। Google-এর নির্দেশনা: https://support.google.com/mail/answer/185833

যে User/Admin account-এ OTP বা alert পাঠাতে চান, তাদের নিজস্ব Gmail address verify করতে হবে। Sender credentials কেবল server-এর `.env`-এ থাকবে।

## 4. User Account ও Gmail Verification

- Signup অথবা Admin Dashboard থেকে account তৈরি করার সময় username, Gmail এবং Smart-Agro password দিতে হবে।
- Gmail-এ 6-digit OTP যাবে; code 10 মিনিট valid থাকবে।
- OTP verify হওয়ার পর username অথবা verified Gmail address দিয়ে login করা যাবে।
- Gmail-এর নিজস্ব password Smart-Agro-তে কখনো দিতে হবে না। Smart-Agro-র আলাদা password ব্যবহার হবে।
- Forgot Password থেকে verified Gmail-এ OTP পাঠিয়ে Smart-Agro password reset করা যাবে।
- Settings থেকে account owner নিজের Gmail যোগ বা পরিবর্তন করে verify করতে পারবেন।

## 5. Automatic Farm Alert Email

Server চালু থাকলে scheduler প্রতি 6 ঘণ্টায় farm records পরীক্ষা করে। Verified User-কে দিনে সর্বোচ্চ একটি summary email পাঠায়, যদি:

- কোনো active animal-এর vaccination date overdue হয় বা আগামী 7 দিনের মধ্যে আসে; অথবা
- কোনো active animal-এর অন্তত 4 দিনের record থাকে এবং recorded operating profit negative হয়।

Server বন্ধ থাকলে scheduler চলবে না। এটি local project/prototype-এর জন্য। Production use-এ dedicated background worker বা cron এবং transactional email provider বিবেচনা করুন।

## 6. Gemini AI Chatbot

Google AI Studio থেকে API key নিন: https://aistudio.google.com/apikey

`.env`-এ যোগ করুন:

```env
GEMINI_API_KEY=your-google-gemini-api-key
GEMINI_MODEL=gemini-3.8-flash
```

Chatbot logged-in account-এর নিজের farm records context হিসেবে পাঠায়। Bangla app language-এ Bangla/Banglish input দিলে বাংলা হরফে উত্তর দেওয়ার instruction দেওয়া আছে। Gemini API-তে quota, API key, network বা provider outage হলে উত্তর আসতে নাও পারে; backend temporary error হলে সর্বোচ্চ 3 বার retry করে।

Google model list: https://ai.google.dev/gemini-api/docs/models

## 7. Subscription

User Subscription page থেকে Starter, Basic, Standard বা Premium plan নির্বাচন করতে পারে। Plan name, price এবং মেয়াদ `data.json`-এ সংরক্ষিত হয়। এই project build-এ payment gateway যুক্ত করা হয়নি, তাই plan selection কোনো payment charge করে না।

## 8. Existing Data ও Backup

`data.json`-এ user accounts, subscription, animals এবং milk records থাকে। Update বা নতুন version চালানোর আগে এই ফাইলের backup রাখুন। নতুন project-এ আপনার বর্তমান `data.json` কপি করলে পুরোনো farm data থাকবে।

`.env` এবং `data.json` public GitHub repository-তে commit করবেন না। `.gitignore`-এ দুটিই বাদ দেওয়া আছে।

## 9. Folder Structure

```text
Smart Agro - Copy/
├── public/
│   ├── admin.html
│   ├── animal.html
│   ├── calc.js
│   ├── css.css
│   ├── index.html
│   ├── q.jpg
│   ├── script.js
│   └── subscription.html
├── routes/
│   ├── adminRoutes.js
│   ├── aiRoutes.js
│   ├── animalRoutes.js
│   ├── authRoutes.js
│   ├── publicRoutes.js
│   └── subscriptionRoutes.js
├── services/
│   ├── emailService.js
│   └── farmAlerts.js
├── .env.example
├── .gitignore
├── authMiddleware.js
├── data.json
├── db.js
├── package-lock.json
├── package.json
└── server.js
```
