# 🔑 How to Add Your Gemini API Key

## Step 1: Get Your API Key

1. Visit [Google AI Studio](https://aistudio.google.com/)
2. Sign in with your Google account
3. Click **"Get API Key"** button
4. Click **"Create API Key"**
5. Copy the API key (starts with `AIzaSy...`)

## Step 2: Add the Key to Your App

**Location**: `/app/backend/.env`

Open the file and find this line:
```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY_HERE"
```

Replace it with your actual key:
```env
GEMINI_API_KEY="AIzaSyABC123def456GHI789jkl..."
```

## Step 3: Restart the Backend

Run this command:
```bash
sudo supervisorctl restart backend
```

## Step 4: Verify Configuration

Check if the key is configured:
```bash
curl http://localhost:8001/api/health
```

You should see:
```json
{
  "status": "healthy",
  "service": "CuraVox Mobile API",
  "gemini_configured": true
}
```

If `gemini_configured` is `true`, you're all set! 🎉

## ⚠️ Important Notes

1. **Keep your API key private** - Never share it or commit it to git
2. **API Key Format** - Should start with `AIzaSy` followed by 33 characters
3. **Free Tier Limits** - Google provides 60 requests per minute for free
4. **If it doesn't work** - Double-check there are no extra spaces or quotes

## 🐛 Troubleshooting

### Problem: "Gemini API key not configured"

**Solution**:
```bash
# Check if the key is set correctly
cat /app/backend/.env | grep GEMINI

# Should output: GEMINI_API_KEY="AIzaSy..."
# NOT: GEMINI_API_KEY="YOUR_GEMINI_API_KEY_HERE"
```

### Problem: "Invalid API key"

**Solutions**:
1. Make sure you copied the entire key
2. Remove any extra spaces before or after the key
3. Generate a new key from Google AI Studio

### Problem: Backend won't start after adding key

```bash
# Check backend logs
tail -20 /var/log/supervisor/backend.err.log

# Restart backend
sudo supervisorctl restart backend
```

## 📱 After Adding the Key

Once you've added your Gemini API key:

1. Open the CuraVox mobile app
2. Create an account or log in
3. Go to the **Scanner** tab
4. Take a photo of any medicine label
5. Wait 2-5 seconds for AI analysis
6. View detailed medicine information!

---

**Need help?** Check the main README.md file for more troubleshooting tips.
