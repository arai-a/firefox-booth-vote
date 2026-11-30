// Features and questions. Edit here, then redeploy. Served to the pages at /api/config.
export default {
  "title": "Pick your Firefox favourite",
  "features": [
    {
      "id": "homepage",
      "name": "Homepage & Widgets",
      "kit": "browser-light-chrome-light-bg"
    },
    {
      "id": "wallpapers",
      "name": "Wallpapers & Customization",
      "kit": "paint-bucket"
    },
    {
      "id": "ai",
      "name": "AI Enhancements",
      "kit": "sparkle-ai"
    },
    {
      "id": "chatbot",
      "name": "AI Chatbot",
      "kit": "glide-ai"
    },
    {
      "id": "smart-window",
      "name": "Smart Window",
      "kit": "hold-icons"
    },
    {
      "id": "sidebar",
      "name": "Sidebar",
      "kit": "browser-history-peek-light-chrome-light-bg"
    },
    {
      "id": "vertical-tabs",
      "name": "Vertical Tabs",
      "kit": "sit-profile"
    },
    {
      "id": "trackers",
      "name": "Ad blocking on iOS",
      "kit": "phone-peek-light-chrome-light-bg"
    },
    {
      "id": "etp",
      "name": "Enhanced Tracking Protection",
      "kit": "shield"
    },
    {
      "id": "extensions",
      "name": "Extensions",
      "kit": "puzzle-extensions-add-ons"
    },
    {
      "id": "tab-groups",
      "name": "Tab Groups",
      "kit": "tab-groups"
    },
    {
      "id": "private",
      "name": "Private Browsing",
      "kit": "cover-eyes"
    },
    {
      "id": "sync",
      "name": "Sync Across Devices",
      "kit": "devices-sync-light"
    },
    {
      "id": "send-tab",
      "name": "Send Tab to Device",
      "kit": "phone-close-up"
    },
    {
      "id": "shake",
      "name": "Shake to Summarize",
      "kit": "shake-trackers-cursors"
    },
    {
      "id": "passwords",
      "name": "Passwords & Autofill",
      "kit": "hold-lock"
    },
    {
      "id": "reader",
      "name": "Reader View",
      "kit": "meditate-clouds"
    },
    {
      "id": "translate",
      "name": "Translation",
      "kit": "mirror"
    },
    {
      "id": "search",
      "name": "Search Engine Choice",
      "kit": "closeup-look-up"
    },
    {
      "id": "shortcuts",
      "name": "Shortcuts",
      "kit": "esc-key-jump"
    },
    {
      "id": "vpn",
      "name": "VPN",
      "kit": "walk-portal"
    },
    {
      "id": "pdf",
      "name": "PDF Editor",
      "kit": "tail-folder-downloads"
    },
    {
      "id": "profiles",
      "name": "Profiles",
      "kit": "separate-sit"
    },
    {
      "id": "containers",
      "name": "Containers",
      "kit": "box-up"
    },
    {
      "id": "devtools",
      "name": "Developer Tools",
      "kit": "lever"
    },
    {
      "id": "pip",
      "name": "Picture-in-Picture",
      "kit": "peek-hole"
    },
    {
      "id": "labs",
      "name": "Firefox Labs",
      "kit": "toggle"
    }
  ],
  "questions": [
    {
      "id": "switch",
      "type": "text",
      "audience": "nonUsers",
      "prompt": "What would make you switch to Firefox?",
      "hint": "Be honest. We can take it.",
      "placeholder": "What would it take?",
      "skippable": true,
      "label": "Would switch"
    },
    {
      "id": "why_fav",
      "type": "text",
      "audience": "users",
      "prompt": "Why is {top} your favourite?",
      "placeholder": "What do you love about it?",
      "skippable": true,
      "label": "Why favourite"
    },
    {
      "id": "pain",
      "type": "text",
      "audience": "users",
      "prompt": "What needs the most work in Firefox?",
      "placeholder": "What gets in your way?",
      "skippable": true,
      "label": "Pain points"
    },
    {
      "id": "missing",
      "type": "text",
      "prompt": "Is anything missing? What should Firefox do next?",
      "placeholder": "Tell us.",
      "skippable": true,
      "label": "Missing / next"
    }
  ],
  "topN": 10
};
