```
# Database
MONGO_URI=mongodb://localhost:27017/          # or your Atlas connection string
DB_NAME=shifa_medicare

# NextAuth
NEXTAUTH_SECRET=                               # openssl rand -base64 32
NEXTAUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=                              # from Google Cloud Console OAuth
GOOGLE_CLIENT_SECRET=

# Email (OTP, password reset)
EMAIL_USER=                                    # Gmail address
EMAIL_PASS=                                    # Gmail App Password (not your login password)

# Payment — SSLCommerz
STORE_ID=
STORE_PASSWD=
SSL_MODE=sandbox                               # "sandbox" or "production"

# Cloudinary (image uploads)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_UPLOAD_PRESET=
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=             # same value, public-exposed copy for client-side widget
NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET=

# Stream (video consultations)
STREAM_API_KEY=
STREAM_SECRET=

# AI symptom triage (chat)
GEMINI_API_KEY=

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
NODE_ENV=development
```