import React, { useState, useEffect, useRef } from "react";

/**
 * MEHFIL SANGEET — DRINKERS' EDITION
 * Visual direction:
 * nostalgic Indian late-night bar / mehfil / old-radio atmosphere
 * with a cinematic floating music player.
 */

const BACKGROUND_IMAGE = "/Peg.png";

const STATIONS = [
  {
    id: "theka",
    name: "THEKA RAAT",
    time: "22:00 — 05:00",
    icon: "🥃",
    desc: "Late-night classics",
  },
  {
    id: "classics",
    name: "MEHFIL CLASSICS",
    time: "09:00 — 18:00",
    icon: "🍷",
    desc: "Old Bollywood melodies",
  },
  {
    id: "chakhna",
    name: "CHAKHNA & CHORDS",
    time: "18:00 — 22:00",
    icon: "🥜",
    desc: "Sad songs & slow evenings",
  },
  {
    id: "oldmonk",
    name: "OLD MONK MELODIES",
    time: "05:00 — 09:00",
    icon: "📻",
    desc: "Quiet morning nostalgia",
  },
];

export default function App() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedDecade, setSelectedDecade] = useState("ALL");

  const [currentView, setCurrentView] = useState("home");
  const [searchQuery, setSearchQuery] = useState("");
  const [genreFilter, setGenreFilter] = useState("ALL");
  const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString());
  const [player, setPlayer] = useState(null);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(70);
  const [showExpandedPlayer, setShowExpandedPlayer] = useState(false);
  const [isPlayerMinimized, setIsPlayerMinimized] = useState(false);
  const [playerError, setPlayerError] = useState("");
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);

  const currentTrackIdxRef = useRef(0);
  const masterPlaylistRef = useRef([]);

  // --- REAL 400-SONG CATALOG ---
  // The old version repeated 7 seed videos 400 times. This version stores
  // real, distinct YouTube results. The catalog is cached so the API is not
  // queried again on every visit.
  const [masterPlaylist, setMasterPlaylist] = useState([]);
  const CATEGORY_FILTERS = [
    "ALL",
    "GHAZALS",
    "SAD",
    "HEARTBREAK",
    "ROMANTIC",
  ];

  const DECADE_FILTERS = ["ALL", "1990s", "2000s", "2010s", "2020s"];

  const filteredCatalog = masterPlaylist.filter((song) => {
    const categoryMatch =
      selectedCategory === "ALL" ||
      String(song.category || "").toUpperCase() === selectedCategory;

    const year = Number(song.year);
    const decadeMatch =
      selectedDecade === "ALL" ||
      (selectedDecade === "1990s" && year >= 1990 && year <= 1999) ||
      (selectedDecade === "2000s" && year >= 2000 && year <= 2009) ||
      (selectedDecade === "2010s" && year >= 2010 && year <= 2019) ||
      (selectedDecade === "2020s" && year >= 2020 && year <= 2029);

    return categoryMatch && decadeMatch;
  });

  const currentTrack = masterPlaylist[currentTrackIdx] || {
    id: -1,
    ytId: "",
    title: "MEHFIL SANGEET",
    artist: "Select a song from Songs",
    station: "MEHFIL",
  };

  useEffect(() => {
    currentTrackIdxRef.current = currentTrackIdx;
    masterPlaylistRef.current = masterPlaylist;
  }, [currentTrackIdx, masterPlaylist]);

  // --- CLOCK ---
  useEffect(() => {
    const clockInterval = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }));
    }, 1000);

    return () => clearInterval(clockInterval);
  }, []);

  // --- PWA INSTALL ---
  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator.standalone === true;

    setIsInstalled(standalone);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const installWebsite = async () => {
    if (!deferredInstallPrompt) {
      window.alert(
        "Install is not available from the browser prompt yet. " +
        "In Chrome/Edge, open the browser menu and choose " +
        "\"Install Mehfil\" or \"Add to desktop\". " +
        "Make sure you are running the site on HTTPS or localhost."
      );
      return;
    }

    try {
      await deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
    } catch (error) {
      console.error("PWA install prompt failed:", error);
    } finally {
      setDeferredInstallPrompt(null);
    }
  };

  // --- YOUTUBE PLAYBACK ENGINE ---
  const ytPlayerRef = useRef(null);
  const ytReadyRef = useRef(false);
  const ytCreatingRef = useRef(false);
  const apiReadyPromiseRef = useRef(null);
  const searchCacheRef = useRef({});
  const failedVideoIdsRef = useRef(new Set());
  const resolvedVideoCacheRef = useRef({});

  const initialRandomStartedRef = useRef(false);

  const getApiKey = () => import.meta.env.VITE_MEHFIL_API_KEY || "";

  const loadYouTubeAPI = () => {
    if (window.YT?.Player) return Promise.resolve();
    if (apiReadyPromiseRef.current) return apiReadyPromiseRef.current;

    apiReadyPromiseRef.current = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      const timeout = window.setTimeout(() => {
        window.onYouTubeIframeAPIReady = previous || null;
        reject(new Error("YouTube IFrame API timed out"));
      }, 15000);

      window.onYouTubeIframeAPIReady = () => {
        window.clearTimeout(timeout);
        if (typeof previous === "function") previous();
        resolve();
      };

      const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existing) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        script.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error("Could not load YouTube IFrame API"));
        };
        document.head.appendChild(script);
      }
    });

    return apiReadyPromiseRef.current;
  };

  const searchYouTube = async (title, artist = "", maxResults = 50) => {
    const key = getApiKey();
    if (!key) throw new Error("Missing VITE_MEHFIL_API_KEY in .env");

    const cacheKey = `${title}|${artist}`.toLowerCase();
    if (searchCacheRef.current[cacheKey]) return searchCacheRef.current[cacheKey];

    const query = `"${title}" "${artist}" Hindi song`;
    const params = new URLSearchParams({
      part: "snippet",
      q: query,
      type: "video",
      maxResults: String(Math.min(50, maxResults)),
      regionCode: "IN",
      relevanceLanguage: "hi",
      videoEmbeddable: "true",
      videoSyndicated: "true",
      key,
    });

    const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
    const data = await response.json();

    if (!response.ok) {
      const reason = data?.error?.errors?.[0]?.reason || data?.error?.message || `HTTP ${response.status}`;
      throw new Error(`YouTube search failed: ${reason}`);
    }

    const ids = (data.items || [])
      .map((item) => item?.id?.videoId)
      .filter(Boolean);

    searchCacheRef.current[cacheKey] = ids;
    return ids;
  };


  // --- CURATED 400-SONG CATALOG ---
  // No random YouTube discovery here. These are hand-selected mood buckets:
  // 100 ghazals + 100 sad + 100 heartbreak + 100 romantic.
  // The list starts from the 1990s era and focuses on Hindi/Urdu listening
  // suitable for a nostalgic, late-night Mehfil. YouTube is queried only
  // when a user actually plays a song, so the catalog itself does not burn
  // search quota.
  const CATALOG_CACHE_KEY = "mehfil-curated-400-v6";

  const CURATED_400_SONGS = [
  {
    "id": 1,
    "ytId": "",
    "title": "Yeh Sheeshe Yeh Sapne",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 2,
    "ytId": "",
    "title": "Hai Husn Kisne Kaha",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 3,
    "ytId": "",
    "title": "Kaun Aayega Yahan",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 4,
    "ytId": "",
    "title": "Main Deewana Hoon Mujhe",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 5,
    "ytId": "",
    "title": "Muh Ki Baat",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 6,
    "ytId": "",
    "title": "Besabab Rooth Ke",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 7,
    "ytId": "",
    "title": "Badla Na Apne Aapko",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 8,
    "ytId": "",
    "title": "Kabhi Jalao Mujhe",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 9,
    "ytId": "",
    "title": "Chand Se Phool Se",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 10,
    "ytId": "",
    "title": "Chahat Des",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 11,
    "ytId": "",
    "title": "Garaj Baras",
    "artist": "Ali Azmat",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 12,
    "ytId": "",
    "title": "Kabhi Aansoo Kabhi Khushboo",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 13,
    "ytId": "",
    "title": "Apne Hathon Ki Lakeeron Mein",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 14,
    "ytId": "",
    "title": "Niklo Na Benaqab",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 15,
    "ytId": "",
    "title": "Sabko Maloom Hai Main Sharabi Nahin",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 16,
    "ytId": "",
    "title": "Aahista",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 17,
    "ytId": "",
    "title": "Ek Taraf Uska Ghar",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 18,
    "ytId": "",
    "title": "Chandi Jaisa Rang Hai Tera",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 19,
    "ytId": "",
    "title": "Thodi Thodi Piya Karo",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 20,
    "ytId": "",
    "title": "Deewaron Se Milkar Rona",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 21,
    "ytId": "",
    "title": "Rukh Se Parda Hata De",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 22,
    "ytId": "",
    "title": "Aur Ahista Kijiye Baatein",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 23,
    "ytId": "",
    "title": "Kahan Gaye Woh Log",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 24,
    "ytId": "",
    "title": "Dil Dhadakne Ka Sabab",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 25,
    "ytId": "",
    "title": "Maikhane Se Sharab Se",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 26,
    "ytId": "",
    "title": "Chupke Chupke Raat Din",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 27,
    "ytId": "",
    "title": "Hungama Hai Kyon Barpa",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 28,
    "ytId": "",
    "title": "Patta Patta Boota Boota",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 29,
    "ytId": "",
    "title": "Kal Chaudhvin Ki Raat Thi",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 30,
    "ytId": "",
    "title": "Faasle Aise Bhi Honge",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 31,
    "ytId": "",
    "title": "Dil Mein Ek Lehar Si Uthi Hai",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 32,
    "ytId": "",
    "title": "Kaisi Chali Hai Ab Ke Hawa",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 33,
    "ytId": "",
    "title": "Apni Tasveer Ko Aankhon Se Lagata Kya Hai",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 34,
    "ytId": "",
    "title": "Humko Kisike Gham Ne Mara",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 35,
    "ytId": "",
    "title": "Ye Baatein Jhoothi Baatein Hain",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 36,
    "ytId": "",
    "title": "Kisi Ko De Ke Dil",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 37,
    "ytId": "",
    "title": "Ranjish Hi Sahi",
    "artist": "Ali Sethi",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 38,
    "ytId": "",
    "title": "Aaj Jaane Ki Zid Na Karo",
    "artist": "Farida Khanum",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 39,
    "ytId": "",
    "title": "Mohabbat Karne Wale Kam Na Honge",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 40,
    "ytId": "",
    "title": "Gulon Mein Rang Bhare",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 41,
    "ytId": "",
    "title": "Zindagi Mein To Sabhi Pyar Kiya Karte Hain",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 42,
    "ytId": "",
    "title": "Mujhe Tum Nazar Se Gira To Rahe Ho",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 43,
    "ytId": "",
    "title": "Shola Tha Jal Bujha Hoon",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 44,
    "ytId": "",
    "title": "Rafta Rafta Woh Meri Hasti Ka Saman Ho Gaye",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 45,
    "ytId": "",
    "title": "Ab Ke Hum Bichhde",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 46,
    "ytId": "",
    "title": "Baat Karni Mujhe Mushkil",
    "artist": "Mehdi Hassan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 47,
    "ytId": "",
    "title": "Woh Kagaz Ki Kashti",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 48,
    "ytId": "",
    "title": "Tum Itna Jo Muskura Rahe Ho",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 49,
    "ytId": "",
    "title": "Hothon Se Chhoo Lo Tum",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 50,
    "ytId": "",
    "title": "Koi Fariyaad",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 51,
    "ytId": "",
    "title": "Tum Ko Dekha To Yeh Khayal Aaya",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 52,
    "ytId": "",
    "title": "Hazaron Khwahishen Aisi",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 53,
    "ytId": "",
    "title": "Tere Khushboo Mein Base Khat",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 54,
    "ytId": "",
    "title": "Pyar Mujhse Jo Kiya Tumne",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 55,
    "ytId": "",
    "title": "Dost Ban Ban Ke Mile Mujhko Mitane Wale",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 56,
    "ytId": "",
    "title": "Apne Haathon Ki Lakeeron Mein",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 57,
    "ytId": "",
    "title": "Sarakti Jaye Hai Rukh Se Naqab",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 58,
    "ytId": "",
    "title": "Yeh Tera Ghar Yeh Mera Ghar",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 59,
    "ytId": "",
    "title": "Jhuki Jhuki Si Nazar",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 60,
    "ytId": "",
    "title": "Kuchh To Majbooriyan Rahi Hongi",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 61,
    "ytId": "",
    "title": "Kuchh Yaadgar-e-Shahar-e-Sitamgar Hi Le Chale",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 62,
    "ytId": "",
    "title": "Woh Kabhi Mil Jaye To Kya Kijiye",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 63,
    "ytId": "",
    "title": "Awaargi",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 64,
    "ytId": "",
    "title": "Mere Shauk Da Nahin Aitbaar",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 65,
    "ytId": "",
    "title": "Yeh Dil Yeh Pagal Dil Mera",
    "artist": "Ghulam Ali",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 66,
    "ytId": "",
    "title": "Aap Ki Yaad Aati Rahi Raat Bhar",
    "artist": "Chitra Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 67,
    "ytId": "",
    "title": "Tera Chehra Kitna Suhana Lagta Hai",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 68,
    "ytId": "",
    "title": "Us Mod Se Shuru Karein",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 69,
    "ytId": "",
    "title": "Din Kuch Aise Guzarta Hai Koi",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 70,
    "ytId": "",
    "title": "Aadmi Aadmi Ko Kya Dega",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 71,
    "ytId": "",
    "title": "Main Aur Meri Tanhai",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 72,
    "ytId": "",
    "title": "Dard Se Mera Daman Bhar De",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 73,
    "ytId": "",
    "title": "Gham Ka Khazana Tera Bhi Hai Mera Bhi",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 74,
    "ytId": "",
    "title": "Socha Nahin Achha Bura",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 75,
    "ytId": "",
    "title": "Teri Aankhon Se Hi",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 76,
    "ytId": "",
    "title": "Apne Hothon Par Sajana Chahta Hoon",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 77,
    "ytId": "",
    "title": "Shaam Se Aankh Mein Nami Si Hai",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 78,
    "ytId": "",
    "title": "Kisko Aati Hai Masihai",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 79,
    "ytId": "",
    "title": "Aap Ko Dekh Kar Dekhta Reh Gaya",
    "artist": "Jagjit Singh",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 80,
    "ytId": "",
    "title": "Mere Qareeb Na Aao",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 81,
    "ytId": "",
    "title": "Aaj Wahi Geet",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 82,
    "ytId": "",
    "title": "Jheel Mein Chand Nazar Aaya",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 83,
    "ytId": "",
    "title": "Har Ek Baat Pe Kehte Ho Tum",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 84,
    "ytId": "",
    "title": "Waqt Ki Baat Hai",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 85,
    "ytId": "",
    "title": "Yeh Alag Baat Hai Saqi",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 86,
    "ytId": "",
    "title": "La Pila De Saqiya",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 87,
    "ytId": "",
    "title": "Dil Hi To Hai",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 88,
    "ytId": "",
    "title": "Sharab Cheez Hi Aisi Hai",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 89,
    "ytId": "",
    "title": "Peene Walon Ko",
    "artist": "Pankaj Udhas",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 90,
    "ytId": "",
    "title": "Koi Aaya Dhadkan Kehti Hai",
    "artist": "Roop Kumar Rathod",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 91,
    "ytId": "",
    "title": "Mahiya Tere Kothe Te",
    "artist": "Hariharan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 92,
    "ytId": "",
    "title": "Naina Re",
    "artist": "Hariharan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 93,
    "ytId": "",
    "title": "Tu Hi Re",
    "artist": "Hariharan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 94,
    "ytId": "",
    "title": "Ay Hairathe",
    "artist": "Hariharan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 95,
    "ytId": "",
    "title": "Bhar Do Jholi Meri",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 96,
    "ytId": "",
    "title": "Mann Ki Lagan",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 97,
    "ytId": "",
    "title": "O Re Piya",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 98,
    "ytId": "",
    "title": "Tere Mast Mast Do Nain",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 99,
    "ytId": "",
    "title": "Afreen Afreen",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 100,
    "ytId": "",
    "title": "Aaj Din Chadheya",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "GHAZALS",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 101,
    "ytId": "",
    "title": "Tadap Tadap Ke",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 102,
    "ytId": "",
    "title": "Sach Keh Raha Hai Deewana",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 103,
    "ytId": "",
    "title": "Awarapan Banjarapan",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 104,
    "ytId": "",
    "title": "Alvida",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 105,
    "ytId": "",
    "title": "Tu Hi Meri Shab Hai",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 106,
    "ytId": "",
    "title": "Zara Sa",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 107,
    "ytId": "",
    "title": "Ya Rabba",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 108,
    "ytId": "",
    "title": "Beete Lamhein",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 109,
    "ytId": "",
    "title": "Aankhon Mein Teri",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 110,
    "ytId": "",
    "title": "Kya Mujhe Pyaar Hai",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 111,
    "ytId": "",
    "title": "Tujhe Sochta Hoon",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 112,
    "ytId": "",
    "title": "Ajab Si",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 113,
    "ytId": "",
    "title": "Aap Ki Kashish",
    "artist": "Himesh Reshammiya",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 114,
    "ytId": "",
    "title": "Jhalak Dikhla Jaa",
    "artist": "Himesh Reshammiya",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 115,
    "ytId": "",
    "title": "Tera Surroor",
    "artist": "Himesh Reshammiya",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 116,
    "ytId": "",
    "title": "Mujhko Yaad Sataye Teri",
    "artist": "Himesh Reshammiya",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 117,
    "ytId": "",
    "title": "Aashiq Banaya Aapne",
    "artist": "Himesh Reshammiya",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 118,
    "ytId": "",
    "title": "Mere Bina",
    "artist": "Nikhil D'Souza",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 119,
    "ytId": "",
    "title": "Ishq Sufiyana",
    "artist": "Kamal Khan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 120,
    "ytId": "",
    "title": "Maahi",
    "artist": "Toshi Sabri",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 121,
    "ytId": "",
    "title": "Tere Bin",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 122,
    "ytId": "",
    "title": "Woh Lamhe Woh Baatein",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 123,
    "ytId": "",
    "title": "Pehli Dafa",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 124,
    "ytId": "",
    "title": "Dil Diyan Gallan",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 125,
    "ytId": "",
    "title": "Tu Jaane Na",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 126,
    "ytId": "",
    "title": "Jeena Jeena",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 127,
    "ytId": "",
    "title": "Tera Hone Laga Hoon",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 128,
    "ytId": "",
    "title": "Aadat",
    "artist": "Jal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 129,
    "ytId": "",
    "title": "Bheegi Si Bhaagi Si",
    "artist": "Mohit Chauhan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 130,
    "ytId": "",
    "title": "Tum Se Hi",
    "artist": "Mohit Chauhan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 131,
    "ytId": "",
    "title": "Phir Se Ud Chala",
    "artist": "Mohit Chauhan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 132,
    "ytId": "",
    "title": "Saadda Haq",
    "artist": "Mohit Chauhan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 133,
    "ytId": "",
    "title": "Tune Jo Na Kaha",
    "artist": "Mohit Chauhan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 134,
    "ytId": "",
    "title": "Mat Aazma Re",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 135,
    "ytId": "",
    "title": "O Meri Jaan",
    "artist": "KK",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 136,
    "ytId": "",
    "title": "Main Aisa Kyun Hoon",
    "artist": "Shaan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 137,
    "ytId": "",
    "title": "Tanha Dil",
    "artist": "Shaan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 138,
    "ytId": "",
    "title": "Bhula Dena",
    "artist": "Mustafa Zahid",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 139,
    "ytId": "",
    "title": "Toh Phir Aao",
    "artist": "Mustafa Zahid",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 140,
    "ytId": "",
    "title": "Tera Mera Rishta",
    "artist": "Mustafa Zahid",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 141,
    "ytId": "",
    "title": "Kaise Mujhe",
    "artist": "Shreya Ghoshal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 142,
    "ytId": "",
    "title": "Aye Dil Laya Hai Bahaar",
    "artist": "Kavita Krishnamurthy",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 143,
    "ytId": "",
    "title": "Tu Bin Bataye",
    "artist": "Madhushree",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 144,
    "ytId": "",
    "title": "Luka Chuppi",
    "artist": "Lata Mangeshkar",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 145,
    "ytId": "",
    "title": "O Saathi Re",
    "artist": "Shreya Ghoshal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 146,
    "ytId": "",
    "title": "Naina",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 147,
    "ytId": "",
    "title": "Channa Mereya",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 148,
    "ytId": "",
    "title": "Agar Tum Saath Ho",
    "artist": "Alka Yagnik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 149,
    "ytId": "",
    "title": "Ae Dil Hai Mushkil",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 150,
    "ytId": "",
    "title": "Phir Bhi Tumko Chaahunga",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 151,
    "ytId": "",
    "title": "Hamari Adhuri Kahani",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 152,
    "ytId": "",
    "title": "Muskurane",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 153,
    "ytId": "",
    "title": "Humdard",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 154,
    "ytId": "",
    "title": "Chhod Diya",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 155,
    "ytId": "",
    "title": "Laal Ishq",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 156,
    "ytId": "",
    "title": "Tujhe Kitna Chahne Lage",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 157,
    "ytId": "",
    "title": "Kalank",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 158,
    "ytId": "",
    "title": "Thodi Jagah",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 159,
    "ytId": "",
    "title": "Shayad",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 160,
    "ytId": "",
    "title": "Khairiyat",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 161,
    "ytId": "",
    "title": "Khairiyat Sad",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 162,
    "ytId": "",
    "title": "Agar Tum Mil Jao",
    "artist": "Shreya Ghoshal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 163,
    "ytId": "",
    "title": "Tujh Mein Rab Dikhta Hai",
    "artist": "Roop Kumar Rathod",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 164,
    "ytId": "",
    "title": "Do Pal",
    "artist": "Lata Mangeshkar",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 165,
    "ytId": "",
    "title": "Main Yahaan Tu Wahaan",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 166,
    "ytId": "",
    "title": "Aankh Hai Bhari Bhari",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 167,
    "ytId": "",
    "title": "Dard Karaara",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 168,
    "ytId": "",
    "title": "Dil Ka Rishta",
    "artist": "Alka Yagnik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 169,
    "ytId": "",
    "title": "Mera Dil Bhi Kitna Pagal Hai",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 170,
    "ytId": "",
    "title": "Tera Fitoor",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 171,
    "ytId": "",
    "title": "Tere Sang Yaara",
    "artist": "Atif Aslam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 172,
    "ytId": "",
    "title": "Mere Rashke Qamar",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 173,
    "ytId": "",
    "title": "Main Rahoon Ya Na Rahoon",
    "artist": "Armaan Malik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 174,
    "ytId": "",
    "title": "Bol Do Na Zara",
    "artist": "Armaan Malik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 175,
    "ytId": "",
    "title": "Sab Tera",
    "artist": "Armaan Malik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 176,
    "ytId": "",
    "title": "Chale Aana",
    "artist": "Armaan Malik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 177,
    "ytId": "",
    "title": "Tera Yaar Hoon Main",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 178,
    "ytId": "",
    "title": "Yaad Hai Na",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 179,
    "ytId": "",
    "title": "Lo Maan Liya",
    "artist": "Arijit Singh",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 180,
    "ytId": "",
    "title": "Sunn Raha Hai",
    "artist": "Ankit Tiwari",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 181,
    "ytId": "",
    "title": "Galliyan",
    "artist": "Ankit Tiwari",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 182,
    "ytId": "",
    "title": "Tu Hai Ki Nahi",
    "artist": "Ankit Tiwari",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 183,
    "ytId": "",
    "title": "Kuch Toh Hua Hai",
    "artist": "Alka Yagnik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 184,
    "ytId": "",
    "title": "Aisa Kyun Hota Hai",
    "artist": "Alka Yagnik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 185,
    "ytId": "",
    "title": "Hum To Deewane Huye",
    "artist": "Alka Yagnik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 186,
    "ytId": "",
    "title": "Judaai Judaai",
    "artist": "Alka Yagnik",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 187,
    "ytId": "",
    "title": "Kisi Se Tum Pyar Karo",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 188,
    "ytId": "",
    "title": "Aaye Ho Meri Zindagi Mein",
    "artist": "Udit Narayan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 189,
    "ytId": "",
    "title": "Pardesi Pardesi",
    "artist": "Udit Narayan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 190,
    "ytId": "",
    "title": "Mera Chand Mujhe Aaya Hai Nazar",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 191,
    "ytId": "",
    "title": "Do Baatein Ho Sakti Hai",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 192,
    "ytId": "",
    "title": "Mujhe Neend Na Aaye",
    "artist": "Udit Narayan",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 193,
    "ytId": "",
    "title": "Dil Hai Ke Manta Nahin",
    "artist": "Anuradha Paudwal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 194,
    "ytId": "",
    "title": "Adayein Bhi Hain",
    "artist": "Anuradha Paudwal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 195,
    "ytId": "",
    "title": "Nazar Ke Samne",
    "artist": "Anuradha Paudwal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 196,
    "ytId": "",
    "title": "Bahut Pyar Karte Hain",
    "artist": "Anuradha Paudwal",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 197,
    "ytId": "",
    "title": "Jeeye To Jeeye Kaise",
    "artist": "Kumar Sanu",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 198,
    "ytId": "",
    "title": "Meri Duniya Tu Hi Re",
    "artist": "Sonu Nigam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 199,
    "ytId": "",
    "title": "Abhi Mujh Mein Kahin",
    "artist": "Sonu Nigam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 200,
    "ytId": "",
    "title": "Main Agar Kahoon",
    "artist": "Sonu Nigam",
    "genre": "SAD",
    "station": "THEKA RAAT",
    "thumbnail": ""
  },
  {
    "id": 201,
    "ytId": "",
    "title": "Achha Sila Diya",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 202,
    "ytId": "",
    "title": "Tum Bin",
    "artist": "Chitra",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 203,
    "ytId": "",
    "title": "Jag Soona Soona Lage",
    "artist": "Rahat Fateh Ali Khan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 204,
    "ytId": "",
    "title": "Tere Bin Main Yun Kaise Jiya",
    "artist": "Atif Aslam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 205,
    "ytId": "",
    "title": "Doorie",
    "artist": "Atif Aslam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 206,
    "ytId": "",
    "title": "Mahiya",
    "artist": "Sajjad Ali",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 207,
    "ytId": "",
    "title": "Tu Hi Haqeeqat",
    "artist": "Javed Ali",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 208,
    "ytId": "",
    "title": "Hale Dil",
    "artist": "Harshit Saxena",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 209,
    "ytId": "",
    "title": "Tujhe Bhula Diya",
    "artist": "Mohit Chauhan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 210,
    "ytId": "",
    "title": "Ishq Wala Love",
    "artist": "Salim Merchant",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 211,
    "ytId": "",
    "title": "Phir Mohabbat",
    "artist": "Mohammed Irfan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 212,
    "ytId": "",
    "title": "Tera Rasta Main Chhodun Na",
    "artist": "Amitabh Bhattacharya",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 213,
    "ytId": "",
    "title": "Teri Jhuki Nazar",
    "artist": "Shafqat Amanat Ali",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 214,
    "ytId": "",
    "title": "Aahista Aahista",
    "artist": "Lucky Ali",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 215,
    "ytId": "",
    "title": "Ek Ajnabee Haseena Se",
    "artist": "Kishore Kumar",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 216,
    "ytId": "",
    "title": "Kaho Naa Pyaar Hai",
    "artist": "Udit Narayan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 217,
    "ytId": "",
    "title": "Mujhe Raat Din Bas",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 218,
    "ytId": "",
    "title": "Sathiya",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 219,
    "ytId": "",
    "title": "O Humdum Suniyo Re",
    "artist": "KK",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 220,
    "ytId": "",
    "title": "Aao Milo Chalo",
    "artist": "Shaan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 221,
    "ytId": "",
    "title": "Jaanam Dekh Lo Mit Gayi Dooriyan",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 222,
    "ytId": "",
    "title": "Dil Mera Churaya Kyun",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 223,
    "ytId": "",
    "title": "Tum Dil Ki Dhadkan Mein",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 224,
    "ytId": "",
    "title": "Dil Ne Yeh Kaha Hai Dil Se",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 225,
    "ytId": "",
    "title": "Mera Mann",
    "artist": "Udit Narayan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 226,
    "ytId": "",
    "title": "Tere Liye",
    "artist": "Atif Aslam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 227,
    "ytId": "",
    "title": "Main Kya Karoon",
    "artist": "Nikhil Paul George",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 228,
    "ytId": "",
    "title": "Saibo",
    "artist": "Shreya Ghoshal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 229,
    "ytId": "",
    "title": "Pee Loon",
    "artist": "Mohit Chauhan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 230,
    "ytId": "",
    "title": "Iktara",
    "artist": "Kavita Seth",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 231,
    "ytId": "",
    "title": "Kya Karoon",
    "artist": "Shankar Mahadevan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 232,
    "ytId": "",
    "title": "Hawayein",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 233,
    "ytId": "",
    "title": "Phir Le Aaya Dil",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 234,
    "ytId": "",
    "title": "Duaa",
    "artist": "Nandini Srikar",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 235,
    "ytId": "",
    "title": "Yeh Junoon",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 236,
    "ytId": "",
    "title": "Aaj Phir",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 237,
    "ytId": "",
    "title": "Mast Magan",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 238,
    "ytId": "",
    "title": "Manwa Laage",
    "artist": "Shreya Ghoshal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 239,
    "ytId": "",
    "title": "Samjhawan",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 240,
    "ytId": "",
    "title": "Hasi",
    "artist": "Ami Mishra",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 241,
    "ytId": "",
    "title": "Hasi Female Version",
    "artist": "Shreya Ghoshal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 242,
    "ytId": "",
    "title": "Bolna",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 243,
    "ytId": "",
    "title": "Kaun Tujhe",
    "artist": "Palak Muchhal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 244,
    "ytId": "",
    "title": "Main Phir Bhi Tumko Chaahunga",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 245,
    "ytId": "",
    "title": "Daryaa",
    "artist": "Ammy Virk",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 246,
    "ytId": "",
    "title": "Mera Pyar Tera Pyar",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 247,
    "ytId": "",
    "title": "Tujhe Kitna Chahne Lage Hum",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 248,
    "ytId": "",
    "title": "Bekhayali",
    "artist": "Sachet Tandon",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 249,
    "ytId": "",
    "title": "Kaise Hua",
    "artist": "Vishal Mishra",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 250,
    "ytId": "",
    "title": "Tera Ban Jaunga",
    "artist": "Akhil Sachdeva",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 251,
    "ytId": "",
    "title": "Haan Main Galat",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 252,
    "ytId": "",
    "title": "Humnava Mere",
    "artist": "Jubin Nautiyal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 253,
    "ytId": "",
    "title": "Tum Hi Aana",
    "artist": "Jubin Nautiyal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 254,
    "ytId": "",
    "title": "Lo Safar",
    "artist": "Jubin Nautiyal",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 255,
    "ytId": "",
    "title": "Kaash Aisa Hota",
    "artist": "Alka Yagnik",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 256,
    "ytId": "",
    "title": "Mere Sohneya",
    "artist": "Sachet Tandon",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 257,
    "ytId": "",
    "title": "Pal Pal Dil Ke Paas",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 258,
    "ytId": "",
    "title": "Tujhe Kitna Chahne Lage Hum Film Version",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 259,
    "ytId": "",
    "title": "Mere Liye Tum Kaafi Ho",
    "artist": "Ayushmann Khurrana",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 260,
    "ytId": "",
    "title": "Ek Ladki Ko Dekha Toh Aisa Laga",
    "artist": "Darshan Raval",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 261,
    "ytId": "",
    "title": "Pehla Pyaar",
    "artist": "Armaan Malik",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 262,
    "ytId": "",
    "title": "Dil Mein Ho Tum",
    "artist": "Armaan Malik",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 263,
    "ytId": "",
    "title": "Jab Tak",
    "artist": "Armaan Malik",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 264,
    "ytId": "",
    "title": "Tanhayee",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 265,
    "ytId": "",
    "title": "Sau Dard",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 266,
    "ytId": "",
    "title": "Sun Raha Hai Male",
    "artist": "Ankit Tiwari",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 267,
    "ytId": "",
    "title": "Ve Maahi",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 268,
    "ytId": "",
    "title": "Aaj Se Teri",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 269,
    "ytId": "",
    "title": "Phir Kabhi",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 270,
    "ytId": "",
    "title": "Channa Mereya Acoustic",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 271,
    "ytId": "",
    "title": "Raabta",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 272,
    "ytId": "",
    "title": "Ik Vaari Aa",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 273,
    "ytId": "",
    "title": "Dekh Lena",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 274,
    "ytId": "",
    "title": "Main Dhoondne Ko Zamaane Mein",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 275,
    "ytId": "",
    "title": "Dil Diyan Gallan Unplugged",
    "artist": "Atif Aslam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 276,
    "ytId": "",
    "title": "Tu Chahiye",
    "artist": "Atif Aslam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 277,
    "ytId": "",
    "title": "Dil Ka Aalam",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 278,
    "ytId": "",
    "title": "Woh Ladki Bahut Yaad Aati Hai",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 279,
    "ytId": "",
    "title": "Mera Chand Mujhe",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 280,
    "ytId": "",
    "title": "Aaj Bhi",
    "artist": "Vishal Mishra",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 281,
    "ytId": "",
    "title": "Kaise Ab Kahen",
    "artist": "Vishal Mishra",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 282,
    "ytId": "",
    "title": "Ranjha",
    "artist": "B Praak",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 283,
    "ytId": "",
    "title": "Tere Naam",
    "artist": "Udit Narayan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 284,
    "ytId": "",
    "title": "Tere Naam Title",
    "artist": "Udit Narayan",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 285,
    "ytId": "",
    "title": "Teri Kasam",
    "artist": "Atif Aslam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 286,
    "ytId": "",
    "title": "Kuch To Hua Hai",
    "artist": "Alka Yagnik",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 287,
    "ytId": "",
    "title": "Tera Chehra",
    "artist": "Adnan Sami",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 288,
    "ytId": "",
    "title": "Kabhi To Nazar Milao",
    "artist": "Adnan Sami",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 289,
    "ytId": "",
    "title": "Lift Kara De",
    "artist": "Adnan Sami",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 290,
    "ytId": "",
    "title": "Bheegi Bheegi Raaton Mein",
    "artist": "Adnan Sami",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 291,
    "ytId": "",
    "title": "Tera Rona",
    "artist": "Adnan Sami",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 292,
    "ytId": "",
    "title": "Mujhe Maaf Karna",
    "artist": "Alka Yagnik",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 293,
    "ytId": "",
    "title": "Aankhon Mein Kajal Hai",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 294,
    "ytId": "",
    "title": "Dil Mera Todo Na",
    "artist": "Kumar Sanu",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 295,
    "ytId": "",
    "title": "Yeh Dil Deewana",
    "artist": "Sonu Nigam",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 296,
    "ytId": "",
    "title": "Dil Se Re",
    "artist": "A.R. Rahman",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 297,
    "ytId": "",
    "title": "Sajni",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 298,
    "ytId": "",
    "title": "Tere Pyaar Mein",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 299,
    "ytId": "",
    "title": "O Maahi",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 300,
    "ytId": "",
    "title": "Sajni Re",
    "artist": "Arijit Singh",
    "genre": "HEARTBREAK",
    "station": "CHAKHNA & CHORDS",
    "thumbnail": ""
  },
  {
    "id": 301,
    "ytId": "",
    "title": "Pehla Nasha",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 302,
    "ytId": "",
    "title": "Do Dil Mil Rahe Hain",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 303,
    "ytId": "",
    "title": "Tujhe Dekha To",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 304,
    "ytId": "",
    "title": "Kuch Kuch Hota Hai",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 305,
    "ytId": "",
    "title": "Tum Mile Dil Khile",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 306,
    "ytId": "",
    "title": "Dheere Dheere Se Meri Zindagi",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 307,
    "ytId": "",
    "title": "Ae Kash Ke Hum",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 308,
    "ytId": "",
    "title": "Baahon Ke Darmiyan",
    "artist": "Alka Yagnik",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 309,
    "ytId": "",
    "title": "Ek Ladki Ko Dekha",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 310,
    "ytId": "",
    "title": "Aankhon Ki Gustakhiyan",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 311,
    "ytId": "",
    "title": "Humko Humise Chura Lo",
    "artist": "Lata Mangeshkar",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 312,
    "ytId": "",
    "title": "Sona Nahi Na Sahi",
    "artist": "Alka Yagnik",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 313,
    "ytId": "",
    "title": "Ho Gaya Hai Tujhko To Pyar Sajna",
    "artist": "Lata Mangeshkar",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 314,
    "ytId": "",
    "title": "Mere Khwabon Mein",
    "artist": "Lata Mangeshkar",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 315,
    "ytId": "",
    "title": "Dil To Pagal Hai",
    "artist": "Lata Mangeshkar",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 316,
    "ytId": "",
    "title": "Are Re Are",
    "artist": "Lata Mangeshkar",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 317,
    "ytId": "",
    "title": "Koi Mil Gaya",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 318,
    "ytId": "",
    "title": "Main Koi Aisa Geet Gaoon",
    "artist": "Abhijeet",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 319,
    "ytId": "",
    "title": "Chand Chupa Badal Mein",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 320,
    "ytId": "",
    "title": "Aankhon Se Tune Kya Keh Diya",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 321,
    "ytId": "",
    "title": "Tera Mera Pyar Sanam",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 322,
    "ytId": "",
    "title": "Mujhe Haq Hai",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 323,
    "ytId": "",
    "title": "Tumse Milna",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 324,
    "ytId": "",
    "title": "Aisa Deewana",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 325,
    "ytId": "",
    "title": "Aapke Pyaar Mein",
    "artist": "Alka Yagnik",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 326,
    "ytId": "",
    "title": "Dil Laga Liya",
    "artist": "Alka Yagnik",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 327,
    "ytId": "",
    "title": "Main Agar Saamne",
    "artist": "Abhijeet",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 328,
    "ytId": "",
    "title": "Na Tum Jaano Na Hum",
    "artist": "Lucky Ali",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 329,
    "ytId": "",
    "title": "Pyaar Ki Ek Kahani",
    "artist": "Shreya Ghoshal",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 330,
    "ytId": "",
    "title": "You Are My Soniya",
    "artist": "Alka Yagnik",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 331,
    "ytId": "",
    "title": "It's Magic",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 332,
    "ytId": "",
    "title": "Kiss Me Baby",
    "artist": "Alisha Chinai",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 333,
    "ytId": "",
    "title": "Kaho Naa Pyaar Hai Title",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 334,
    "ytId": "",
    "title": "Tum Ho",
    "artist": "Mohit Chauhan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 335,
    "ytId": "",
    "title": "Tum Tak",
    "artist": "Javed Ali",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 336,
    "ytId": "",
    "title": "Nazm Nazm",
    "artist": "Arko",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 337,
    "ytId": "",
    "title": "Humsafar",
    "artist": "Akhil Sachdeva",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 338,
    "ytId": "",
    "title": "Janam Janam",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 339,
    "ytId": "",
    "title": "Gerua",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 340,
    "ytId": "",
    "title": "Jeene Laga Hoon",
    "artist": "Atif Aslam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 341,
    "ytId": "",
    "title": "Lut Gaye",
    "artist": "Jubin Nautiyal",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 342,
    "ytId": "",
    "title": "Meri Aashiqui",
    "artist": "Rochak Kohli",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 343,
    "ytId": "",
    "title": "Kaise Mujhe Tum Mil Gayi",
    "artist": "Shreya Ghoshal",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 344,
    "ytId": "",
    "title": "Pehli Baar Mohabbat",
    "artist": "Mohit Chauhan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 345,
    "ytId": "",
    "title": "Khaabon Ke Parinday",
    "artist": "Alyssa Mendonsa",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 346,
    "ytId": "",
    "title": "Dil Ibaadat",
    "artist": "KK",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 347,
    "ytId": "",
    "title": "Kesariya",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 348,
    "ytId": "",
    "title": "Apna Bana Le",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 349,
    "ytId": "",
    "title": "Satranga",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 350,
    "ytId": "",
    "title": "Ve Kamleya",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 351,
    "ytId": "",
    "title": "Mere Haath Mein",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 352,
    "ytId": "",
    "title": "Tumhi Dekho Naa",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 353,
    "ytId": "",
    "title": "Main Hoon Na",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 354,
    "ytId": "",
    "title": "Tumse Milke Dil Ka",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 355,
    "ytId": "",
    "title": "Pyaar Mein Hota Hai Kya",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 356,
    "ytId": "",
    "title": "Gale Lag Ja",
    "artist": "Javed Ali",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 357,
    "ytId": "",
    "title": "Ishq Hua",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 358,
    "ytId": "",
    "title": "O Jaana",
    "artist": "Kunal Ganjawala",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 359,
    "ytId": "",
    "title": "Jaane Dil Mein",
    "artist": "Lata Mangeshkar",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 360,
    "ytId": "",
    "title": "Sajde",
    "artist": "KK",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 361,
    "ytId": "",
    "title": "Kuch Is Tarah",
    "artist": "Atif Aslam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 362,
    "ytId": "",
    "title": "Mahiya Ve",
    "artist": "Shafqat Amanat Ali",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 363,
    "ytId": "",
    "title": "Main Rang Sharbaton Ka",
    "artist": "Atif Aslam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 364,
    "ytId": "",
    "title": "Tu Mohabbat Hai",
    "artist": "Atif Aslam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 365,
    "ytId": "",
    "title": "Humko Deewana Kar Gaye",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 366,
    "ytId": "",
    "title": "Pehli Nazar Mein",
    "artist": "Atif Aslam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 367,
    "ytId": "",
    "title": "Mera Dil Tera Deewana",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 368,
    "ytId": "",
    "title": "Chura Ke Dil Mera",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 369,
    "ytId": "",
    "title": "Aankhon Mein Kya",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 370,
    "ytId": "",
    "title": "Odhli Chunariya",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 371,
    "ytId": "",
    "title": "Mujhe Pyaar Hua Allah Miya",
    "artist": "Alka Yagnik",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 372,
    "ytId": "",
    "title": "Teri Chunnariya",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 373,
    "ytId": "",
    "title": "Tere Dar Pe Sanam",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 374,
    "ytId": "",
    "title": "Aye Mere Humsafar",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 375,
    "ytId": "",
    "title": "Humko Sirf Tumse Pyar Hai",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 376,
    "ytId": "",
    "title": "Aankhon Se Tune Kya Keh Diya Reprise",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 377,
    "ytId": "",
    "title": "Tera Mera Pyar",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 378,
    "ytId": "",
    "title": "Chand Ne Kuch Kaha",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 379,
    "ytId": "",
    "title": "Aankhon Mein Neendein",
    "artist": "Shreya Ghoshal",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 380,
    "ytId": "",
    "title": "Tera Ban Jaunga Reprise",
    "artist": "Akhil Sachdeva",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 381,
    "ytId": "",
    "title": "Phir Aur Kya Chahiye",
    "artist": "Arijit Singh",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 382,
    "ytId": "",
    "title": "Kaho Naa Pyaar Hai Title Song",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 383,
    "ytId": "",
    "title": "Chura Ke Dil Mera Goriya Chali",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 384,
    "ytId": "",
    "title": "Tum Bin Jaaoon Kahan",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 385,
    "ytId": "",
    "title": "Aaja Mahiya",
    "artist": "Udit Narayan",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 386,
    "ytId": "",
    "title": "Mere Sang To Chal",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 387,
    "ytId": "",
    "title": "Jab Koi Baat Bigad Jaye",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 388,
    "ytId": "",
    "title": "Yeh Kaali Kaali Aankhen",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 389,
    "ytId": "",
    "title": "Mere Humsafar",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 390,
    "ytId": "",
    "title": "Tere Chehre Se Nazar Nahin Hat Ti",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 391,
    "ytId": "",
    "title": "Aankhon Mein Base Ho Tum",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 392,
    "ytId": "",
    "title": "Tumhe Apna Banane Ki Kasam",
    "artist": "Anuradha Paudwal",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 393,
    "ytId": "",
    "title": "Meri Sanson Mein Basa Hai",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 394,
    "ytId": "",
    "title": "Pyaar Ke Kagaz Pe",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 395,
    "ytId": "",
    "title": "Mera Pyar Dildar",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 396,
    "ytId": "",
    "title": "Aap Ki Aankhon Mein Kuch",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 397,
    "ytId": "",
    "title": "Tere Ishq Mein Nachenge",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 398,
    "ytId": "",
    "title": "Tujhe Na Dekhun To",
    "artist": "Anuradha Paudwal",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 399,
    "ytId": "",
    "title": "Mera Sanam Sabse Pyara",
    "artist": "Kumar Sanu",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  },
  {
    "id": 400,
    "ytId": "",
    "title": "Tera Mera Milna",
    "artist": "Sonu Nigam",
    "genre": "ROMANTIC",
    "station": "MEHFIL CLASSICS",
    "thumbnail": ""
  }
];

  const load400SongCatalog = async () => {
    // The metadata itself is local and deterministic. We only persist it
    // for fast startup; no API search is performed while loading the page.
    const songs = CURATED_400_SONGS.map((song) => ({
      ...song,
      id: song.id,
      ytId: "",
    }));

    try {
      localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(songs));
    } catch {}

    return songs;
  };

  const getPlayableVideoId = async (track) => {
    const cacheKey = `${track.id}|${track.title}|${track.artist}`.toLowerCase();

    // Fastest path: current in-memory cache.
    if (resolvedVideoCacheRef.current[cacheKey]) {
      return resolvedVideoCacheRef.current[cacheKey];
    }

    // Next fastest path: the catalog already has a resolved video ID.
    if (track.ytId && !failedVideoIdsRef.current.has(track.ytId)) {
      resolvedVideoCacheRef.current[cacheKey] = track.ytId;
      return track.ytId;
    }

    // Last resort: one YouTube search, then cache the result.
    const ids = await searchYouTube(
      track.title.replace(/\s*\(Archive #\d+\)/, ""),
      track.artist
    );

    const candidate = ids.find(
      (id) => !failedVideoIdsRef.current.has(id)
    );

    if (!candidate) {
      throw new Error(
        `No embeddable YouTube result found for ${track.artist} - ${track.title}`
      );
    }

    track.ytId = candidate;
    resolvedVideoCacheRef.current[cacheKey] = candidate;

    return candidate;
  };

  const playResolvedTrack = async (idx, fromUserGesture = false) => {
    const track = masterPlaylistRef.current[idx];
    if (!track) return;

    currentTrackIdxRef.current = idx;
    setCurrentTrackIdx(idx);
    setProgress(0);
    setIsPlaying(false);
    setPlayerError("");

    try {
      // Resolve the song and load the YouTube API at the same time.
      // This removes unnecessary serial waiting and makes first playback faster.
      const [videoId] = await Promise.all([
        getPlayableVideoId(track),
        loadYouTubeAPI(),
      ]);

      if (!ytPlayerRef.current && !ytCreatingRef.current) {
        ytCreatingRef.current = true;

        ytPlayerRef.current = new window.YT.Player("yt-hidden-player", {
          width: "480",
          height: "270",
          videoId: "",
          playerVars: {
            autoplay: 0,
            controls: 0,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              ytReadyRef.current = true;
              setPlayer(event.target);
              event.target.setVolume(volume);
            },

            onStateChange: (event) => {
              if (event.data === window.YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setPlayerError("");
              }

              if (event.data === window.YT.PlayerState.PAUSED) {
                setIsPlaying(false);
              }

              if (
                event.data === window.YT.PlayerState.ENDED &&
                masterPlaylistRef.current.length > 0
              ) {
                const next =
                  (currentTrackIdxRef.current + 1) %
                  masterPlaylistRef.current.length;

                playResolvedTrack(next, false);
              }
            },

            onAutoplayBlocked: () => {
              setIsPlaying(false);
            },

            onError: async (event) => {
              const badId = event?.target?.getVideoData?.()?.video_id;

              if (badId) {
                failedVideoIdsRef.current.add(badId);
              }

              const selectedIndex = currentTrackIdxRef.current;
              const selectedTrack = masterPlaylistRef.current[selectedIndex];

              if (!selectedTrack) {
                setIsPlaying(false);
                return;
              }

              if ([100, 101, 150, 153, 2, 5].includes(event.data)) {
                try {
                  const freshIds = await searchYouTube(
                    selectedTrack.title
                      .replace(/\s*\(Archive #\d+\)/, "")
                      .trim(),
                    selectedTrack.artist
                  );

                  const replacement = freshIds.find(
                    (id) =>
                      id !== badId &&
                      !failedVideoIdsRef.current.has(id)
                  );

                  if (replacement) {
                    selectedTrack.ytId = replacement;

                    const cacheKey =
                      `${selectedTrack.id}|${selectedTrack.title}|${selectedTrack.artist}`.toLowerCase();

                    resolvedVideoCacheRef.current[cacheKey] = replacement;

                    setPlayerError("");
                    event.target.setVolume(volume);

                    event.target.loadVideoById({
                      videoId: replacement,
                      startSeconds: 0,
                    });

                    return;
                  }
                } catch (error) {
                  console.error("Replacement search failed:", error);
                }

                setIsPlaying(false);
                setPlayerError(
                  `Could not play "${selectedTrack.title.replace(
                    /\s*\(Archive #\d+\)/,
                    ""
                  )}". Try another version.`
                );
              }
            },
          },
        });
      }

      // Wait only if this is the first player creation.
      if (!ytReadyRef.current) {
        const started = Date.now();

        while (!ytReadyRef.current && Date.now() - started < 10000) {
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
      }

      if (!ytPlayerRef.current || !ytReadyRef.current) {
        throw new Error("YouTube player was not ready");
      }

      ytPlayerRef.current.setVolume(volume);

      // loadVideoById loads AND starts the selected song.
      ytPlayerRef.current.loadVideoById({
        videoId,
        startSeconds: 0,
      });

      // Mark the track ready immediately; YouTube will confirm with PLAYING.
      setIsPlaying(true);
    } catch (error) {
      console.error("MEHFIL playback error:", error);
      setIsPlaying(false);
      setPlayerError(error?.message || "Unable to play this song.");
    }
  };

  useEffect(() => {
    masterPlaylistRef.current = masterPlaylist;
  }, [masterPlaylist]);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        const songs = await load400SongCatalog();
        if (cancelled || !songs.length) return;

        masterPlaylistRef.current = songs;
        setMasterPlaylist(songs);

        // Pick a different song on each fresh page load.
        const randomIndex = Math.floor(Math.random() * songs.length);

        currentTrackIdxRef.current = randomIndex;
        setCurrentTrackIdx(randomIndex);

        if (!initialRandomStartedRef.current) {
          initialRandomStartedRef.current = true;

          // Start the first random track after the player/container exists.
          window.setTimeout(() => {
            if (!cancelled) {
              playResolvedTrack(randomIndex, false).catch((error) => {
                console.error("Initial random playback error:", error);
              });
            }
          }, 150);
        }
      } catch (error) {
        console.error("400-song catalog error:", error);
        if (!cancelled) setPlayerError(error.message);
      }
    };

    boot();

    loadYouTubeAPI().catch((error) =>
      console.error("YouTube API load error:", error)
    );

    return () => {
      cancelled = true;
    };
  }, []);

  // --- PROGRESS ---
  useEffect(() => {
    const interval = setInterval(() => {
      if (player && player.getCurrentTime) {
        const current = player.getCurrentTime() || 0;
        const total = player.getDuration() || 0;
        setDuration(total);
        setProgress(total ? (current / total) * 100 : 0);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [player]);

  // --- VOLUME ---
  useEffect(() => {
    if (player?.setVolume) player.setVolume(volume);
  }, [volume, player]);

  const togglePlay = async () => {
    try {
      if (!ytPlayerRef.current || !ytReadyRef.current) {
        await playResolvedTrack(currentTrackIdxRef.current, true);
        return;
      }

      if (isPlaying) {
        ytPlayerRef.current.pauseVideo();
      } else {
        ytPlayerRef.current.playVideo();
      }
    } catch (error) {
      console.error("Play/Pause error:", error);
      setIsPlaying(false);
    }
  };

  const playTrack = (idx) => {
    if (!masterPlaylist[idx]) return;
    playResolvedTrack(idx, true);
  };

  const nextTrack = () => {
    if (!masterPlaylist.length) return;

    const next =
      (currentTrackIdxRef.current + 1) % masterPlaylist.length;

    playResolvedTrack(next, true);
  };

  const prevTrack = () => {
    if (!masterPlaylist.length) return;

    const prev =
      (currentTrackIdxRef.current - 1 + masterPlaylist.length) %
      masterPlaylist.length;

    playResolvedTrack(prev, true);
  };

  const seek = (e) => {
    if (!player || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const percent = Math.min(
      100,
      Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)
    );
    player.seekTo((percent / 100) * duration, true);
    setProgress(percent);
  };

  const formatTime = (seconds) => {
    if (!seconds || Number.isNaN(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${mins}:${secs}`;
  };

  const filteredSongs = filteredCatalog.filter((song) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    return (
      String(song.title || "").toLowerCase().includes(q) ||
      String(song.artist || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="mehfil-app">
      {/* CINEMATIC BACKGROUND */}
      <div
        className="mehfil-bg"
        style={{
          backgroundImage: `
            linear-gradient(180deg, rgba(10,7,6,.30) 0%, rgba(10,7,6,.48) 42%, rgba(10,7,6,.84) 100%),
            url("${BACKGROUND_IMAGE}")
          `,
        }}
      />
      <div className="mehfil-vignette" />
      <div className="film-grain" />

      {/* YOUTUBE HIDDEN PLAYER */}
      <div id="yt-hidden-player" className="yt-hidden-player" />

      {/* TOP BAR */}
      <header className="topbar">
        <div className="clock-pill">
          <span className="live-dot" />
          <span>{currentTime}</span>
        </div>

        <div className="top-center">
          <span className="online-dot" />
          <span>{(1109 + (masterPlaylist.length % 37)).toLocaleString()} online</span>
        </div>

        <nav className="top-actions">
          <a
            className="glass-btn top-link"
            href="https://open.spotify.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Spotify
          </a>
          <a
            className="glass-btn top-link"
            href="https://music.youtube.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            YT Music
          </a>
          {!isInstalled && (
            <button
              className="glass-btn install-btn"
              onClick={installWebsite}
              title="Install Mehfil on your device"
            >
              ⬇ Install
            </button>
          )}

          <button
            className={`glass-btn ${currentView === "home" ? "active" : ""}`}
            onClick={() => setCurrentView("home")}
          >
            ☰ Mehfil
          </button>
          <button
            className={`glass-btn ${currentView === "vault" ? "active" : ""}`}
            onClick={() => setCurrentView("vault")}
          >
            ♫ Songs
          </button>
        </nav>
      </header>

      {/* HERO */}
      <main className="main-content">
        {currentView === "home" ? (
          <section className="blank-home" aria-label="Mehfil home">
            {/* Intentionally blank: only the global player remains visible. */}
          </section>
        ) : (
          <section className="vault">
            <div className="vault-head">
              <div>
                <div className="section-kicker">THE LATE NIGHT MEHFIL</div>
                <p> different songs • old voices • unfinished memories</p>
              </div>

             
            </div>

        
            <div className="song-list custom-scrollbar">
              {filteredSongs.map((song) => (
                <button
                  key={song.id}
                  onClick={() => playTrack(masterPlaylist.findIndex((item) => item.id === song.id))}
                  className={`song-row ${
                    currentTrackIdx === masterPlaylist.findIndex((item) => item.id === song.id)
                      ? "selected"
                      : ""
                  }`}
                >
                  <span className="song-number">
                    {(song.id + 1).toString().padStart(2, "0")}
                  </span>
                  <span className="song-meta">
                    <strong>{song.title}</strong>
                    <small>{song.artist}</small>
                  </span>
                  <span className="song-station">{song.station}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        <footer className="mehfil-footer">
  <div className="footer-owner">
    Created By — <strong>Pankaj</strong>
  </div>

  <div className="footer-disclaimer">
    <p>
      Audio plays through YouTube’s embedded player. Nothing is hosted on this
      site, and all rights stay with the labels, composers and performers.
      Song credits are put together from film soundtrack listings.
    </p>

    <p>
      If you hold rights to anything here and want it taken off, email{" "}
      <a href="mailto:pankajsss7238@gmail.com">
        pankajsss7238@gmail.com
      </a>{" "}
      and it comes down.
    </p>
  </div>
</footer>
      </main>

      {/* FLOATING PLAYER */}
      <footer className={`player-dock ${isPlayerMinimized ? "minimized" : ""}`}>
        {isPlayerMinimized ? (
          <div className="player-mini-bar">
            <button
              className="player-mini-art"
              onClick={() => setIsPlayerMinimized(false)}
              aria-label="Expand player"
            >
              <span>♫</span>
            </button>

            <div className="player-mini-info" onClick={() => setIsPlayerMinimized(false)}>
              <strong>
                {currentTrack.title.replace(/\s*\(Archive #\d+\)/, "")}
              </strong>
              <small>{currentTrack.artist}</small>
            </div>

            <button
              className="player-mini-prev"
              onClick={prevTrack}
              aria-label="Previous song"
            >
              |◀
            </button>

            <button
              className="player-mini-play"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? "Ⅱ" : "▶"}
            </button>

            <button
              className="player-mini-next"
              onClick={nextTrack}
              aria-label="Next song"
            >
              ▶|
            </button>

            <button
              className="player-expand-btn"
              onClick={() => setIsPlayerMinimized(false)}
              aria-label="Expand player"
              title="Expand player"
            >
              ↑
            </button>
          </div>
        ) : (
          <div className="player-bar">
            <button
              className={`album-art ${isPlaying ? "spinning" : ""}`}
              onClick={() => setShowExpandedPlayer(true)}
              aria-label="Open player"
            >
              <span>♫</span>
            </button>

            <div className="track-info">
              <div className="track-title">
                {currentTrack.title.replace(/\s*\(Archive #\d+\)/, "")}
              </div>
              <div className="track-artist">
                {currentTrack.artist} • {currentTrack.station}
              </div>

              <div className="progress-wrap">
                <button
                  className="progress-track"
                  onClick={seek}
                  aria-label="Seek"
                >
                  <span style={{ width: `${progress}%` }} />
                </button>
                <span className="time">
                  {formatTime((progress / 100) * duration)} / {formatTime(duration)}
                </span>
              </div>
            </div>

            <div className="player-controls">
              <button onClick={prevTrack} className="control-btn" aria-label="Previous">
                |◀
              </button>

              <button
                onClick={togglePlay}
                className="play-btn"
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? "Ⅱ" : "▶"}
              </button>

              <button onClick={nextTrack} className="control-btn" aria-label="Next">
                ▶|
              </button>
            </div>

            <div className="volume-control">
              <span>◖</span>
              <input
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
              />
            </div>

            <button
              className="player-minimize-btn"
              onClick={() => setIsPlayerMinimized(true)}
              aria-label="Minimize player"
              title="Minimize player"
            >
              ↓
            </button>
          </div>
        )}
      </footer>

      {/* EXPANDED PLAYER */}
      {showExpandedPlayer && (
        <div className="expanded-player">
          <div
            className="expanded-bg"
            style={{
              backgroundImage: `
                linear-gradient(rgba(10,7,6,.52), rgba(10,7,6,.92)),
                url("${BACKGROUND_IMAGE}")
              `,
            }}
          />

          <button
            className="close-expanded"
            onClick={() => setShowExpandedPlayer(false)}
          >
            ×
          </button>

          <div className="expanded-content">
            <div className="expanded-art">
              <span>♫</span>
            </div>

            <div className="section-kicker">NOW PLAYING • {currentTrack.station}</div>

            <h2>{currentTrack.title.replace(/\s*\(Archive #\d+\)/, "")}</h2>
            <p>{currentTrack.artist}</p>

            <div className="expanded-progress" onClick={seek}>
              <span style={{ width: `${progress}%` }} />
            </div>

            <div className="expanded-times">
              <span>{formatTime((progress / 100) * duration)}</span>
              <span>{formatTime(duration)}</span>
            </div>

            <div className="expanded-controls">
              <button onClick={prevTrack}>|◀</button>
              <button className="expanded-play" onClick={togglePlay}>
                {isPlaying ? "Ⅱ" : "▶"}
              </button>
              <button onClick={nextTrack}>▶|</button>
            </div>

            <p className="memory-quote">
              "For late nights, old whiskey, empty streets, and the things we never said."
            </p>
          </div>
        </div>
      )}

      <style>{`
        .mehfil-player-error {
          position: fixed;
          left: 50%;
          bottom: 118px;
          transform: translateX(-50%);
          z-index: 1000;
          max-width: min(90vw, 720px);
          padding: 8px 14px;
          border: 1px solid rgba(184,137,82,.35);
          border-radius: 999px;
          background: rgba(20,12,9,.9);
          color: #e8d8b8;
          font: 10px/1.4 monospace;
          letter-spacing: .04em;
          text-align: center;
          backdrop-filter: blur(12px);
        }
      `}</style>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Noto+Serif+Devanagari:wght@400;500;700;900&family=Space+Mono:wght@400;700&display=swap');

        :root {
          --cream: #e8d8b8;
          --muted: #bca987;
          --amber: #b88952;
          --brown: #2b1d18;
          --deep: #0d0a09;
          --line: rgba(232,216,184,.18);
        }

        * { box-sizing: border-box; }

        body {
          margin: 0;
          background: var(--deep);
          color: var(--cream);
        }

        button, input { font: inherit; }

        .mehfil-app {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          position: relative;
          overflow-x: hidden;
          background: #0d0a09;
          color: var(--cream);
          font-family: Georgia, "Times New Roman", serif;
        }

        .mehfil-bg {
          position: fixed;
          inset: 0;
          z-index: 0;
          background-size: cover;
          background-position: center;
          background-repeat: no-repeat;
          transform: scale(1.015);
          filter: saturate(.82) contrast(1.05);
          transition: background-image 1s ease;
        }

        .mehfil-vignette {
          position: fixed;
          inset: 0;
          z-index: 1;
          pointer-events: none;
          background: radial-gradient(ellipse at center, transparent 22%, rgba(0,0,0,.68) 100%);
        }

        .film-grain {
          position: fixed;
          inset: 0;
          z-index: 2;
          pointer-events: none;
          opacity: .055;
          mix-blend-mode: screen;
          background-image:
            repeating-radial-gradient(circle at 17% 31%, rgba(255,255,255,.5) 0 1px, transparent 1px 4px),
            repeating-radial-gradient(circle at 73% 67%, rgba(255,255,255,.35) 0 1px, transparent 1px 5px);
        }

        .yt-hidden-player {
          position: fixed;
          width: 480px;
          height: 270px;
          right: -520px;
          bottom: 12px;
          z-index: 3;
          opacity: 0.01;
          pointer-events: none;
          overflow: hidden;
          border-radius: 8px;
        }

        .top-link {
          text-decoration: none;
          display: inline-flex;
          align-items: center;
        }

        .blank-home {
          min-height: calc(100vh - 120px);
          width: 100%;
        }

        .yt-hidden-player iframe {
          width: 480px !important;
          height: 270px !important;
        }

       .topbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;

  z-index: 1000;

  height: 68px;

  display: flex;
  align-items: center;

  padding: 0 24px;

  box-sizing: border-box;

  background: rgba(10, 7, 6, 0.82);
  border-bottom: 1px solid rgba(232, 216, 184, 0.10);

  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
}

        .clock-pill,
        .glass-btn {
          border: 1px solid rgba(232,216,184,.2);
          background: rgba(20,14,12,.48);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          color: var(--cream);
          box-shadow: 0 8px 25px rgba(0,0,0,.22);
        }
.mehfil-footer {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 20px 14px;
  margin:0;
  min-height: 72px;
  position: relative;
  border-top: 1px solid rgba(232, 216, 184, 0.08);
  background: rgba(8, 6, 5, 0.58);
  color: rgba(232, 216, 184, 0.38);
  font-family: "Space Mono", monospace;
  font-size: 12px;
  line-height: 1.75;
  text-align: center;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.footer-owner {

  margin: 0 0 3px;
  color: rgba(232, 216, 184, 0.75);
  font-family: "Cormorant Garamond", Georgia, serif;
  font-size: 15px;
  font-weight: 500;

  letter-spacing: 0.04em;
}

.footer-owner strong {
 color: #c89c60;
  font-weight: 600;
  }

.footer-disclaimer {
width: min(760px, 100%);
  margin: 0 auto;
}

.footer-disclaimer p {
  margin: 2px 0;
}

.footer-disclaimer a {
  color: #c89c60;
  text-decoration: none;
}

.footer-disclaimer a:hover {
  color: #e0b879;

  text-decoration: underline;
}

@media (max-width: 700px) {

  .mehfil-footer {
    padding: 25px 18px 140px;
    font-size: 8px;
  }
}
        .clock-pill {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 7px 12px;
          border-radius: 999px;
          font: 11px "Space Mono", monospace;
          letter-spacing: .08em;
        }

        .live-dot {
          width: 5px;
          height: 5px;
          border-radius: 50%;
          background: #b88952;
          box-shadow: 0 0 8px rgba(184,137,82,.8);
        }

    .top-center {
  position: absolute;

  top: 50%;
  left: 50%;

  transform: translate(-50%, -50%);

  z-index: 20;

  display: none;
  align-items: center;
  justify-content: center;

  gap: 8px;

  padding: 6px 12px;

  color: rgba(232, 216, 184, 0.75);

  background: rgba(12, 8, 7, 0.45);

  border: 1px solid rgba(232, 216, 184, 0.08);

  border-radius: 999px;

  font-family: "Space Mono", monospace;
  font-size: 10px;

  letter-spacing: 0.08em;

  white-space: nowrap;

  pointer-events: none;

  visibility: visible !important;
  opacity: 1 !important;
}

.online-dot {
  width: 7px;
  height: 7px;

  flex: 0 0 7px;

  border-radius: 50%;

  background: #83a86b;

  box-shadow:
    0 0 6px rgba(131, 168, 107, 0.8),
    0 0 12px rgba(131, 168, 107, 0.35);
}
       .top-actions {
  margin-left: auto;

  display: flex;
  align-items: center;
  justify-content: flex-end;

  gap: 8px;

  flex-wrap: nowrap;

  position: relative;

  z-index: 30;
}
        .glass-btn {
          cursor: pointer;
          padding: 7px 12px;
          border-radius: 999px;
          font: 11px "Space Mono", monospace;
          transition: .25s ease;
        }

        .glass-btn:hover,
        .glass-btn.active {
          background: rgba(184,137,82,.25);
          border-color: rgba(232,216,184,.38);
          color: #fff1d1;
        }

.main-content {
  position: relative;
  width: 100%;

  /* navbar height */
  padding-top: 68px;
  padding-bottom: 0;

  margin: 0;
  box-sizing: border-box;
}

        .hero {
          min-height: 48vh;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          text-align: center;
          max-width: 1050px;
          margin: 0 auto;
        }

        .hero-eyebrow,
        .section-kicker {
          color: var(--amber);
          font: 11px "Space Mono", monospace;
          letter-spacing: .38em;
          text-transform: uppercase;
        }

        .hero-title {
          margin: 16px 0 8px;
          font-size: clamp(56px, 9vw, 128px);
          line-height: .95;
          font-weight: 900;
          letter-spacing: -.045em;
          color: #f0dfbd;
          text-shadow: 0 10px 40px rgba(0,0,0,.65);
        }

        .hero-title span { color: #c39962; }

        .hero-line {
          margin: 20px 0 0;
          color: rgba(232,216,184,.78);
          font-size: clamp(15px, 1.6vw, 20px);
          font-style: italic;
          text-shadow: 0 3px 15px #000;
        }

        .hero-subline {
          margin-top: 24px;
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          justify-content: center;
          color: rgba(232,216,184,.46);
          font: 9px "Space Mono", monospace;
          letter-spacing: .25em;
        }

        .hero-subline i { color: var(--amber); }

        .station-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0,1fr));
          max-width: 1250px;
          margin: 0 auto;
          border-top: 1px solid var(--line);
          border-left: 1px solid var(--line);
          background: rgba(15,10,8,.42);
          backdrop-filter: blur(5px);
        }

        .station-row {
          appearance: none;
          text-align: left;
          color: var(--cream);
          cursor: pointer;
          padding: 14px 16px;
          min-height: 72px;
          border: 0;
          border-right: 1px solid var(--line);
          border-bottom: 1px solid var(--line);
          background: rgba(30,20,16,.42);
          transition: .3s ease;
        }

        .station-row:hover {
          background: rgba(184,137,82,.13);
          padding-left: 22px;
        }

        .station-time {
          color: var(--amber);
          font: 8px "Space Mono", monospace;
          margin-bottom: 3px;
        }

        .station-name {
          font-size: 14px;
          font-weight: 700;
          letter-spacing: .08em;
        }

        .station-desc {
          margin-top: 3px;
          color: rgba(232,216,184,.45);
          font: 9px "Space Mono", monospace;
        }

        .now-playing {
          text-align: center;
          max-width: 650px;
          margin: 32px auto 0;
          padding-bottom: 15px;
        }

        .record-mark {
          width: 35px;
          height: 35px;
          display: grid;
          place-items: center;
          margin: 0 auto 10px;
          border: 1px solid rgba(232,216,184,.38);
          border-radius: 50%;
          color: var(--amber);
          font-size: 14px;
          box-shadow: inset 0 0 0 5px rgba(232,216,184,.035);
        }

        .rotation-label {
          color: rgba(232,216,184,.56);
          font: 9px "Space Mono", monospace;
          letter-spacing: .1em;
        }

        .now-playing h2 {
          margin: 12px 0 4px;
          font-size: clamp(18px, 2vw, 25px);
          letter-spacing: .03em;
        }

        .now-playing .artist {
          color: var(--amber);
          font-size: 14px;
        }

        .now-playing p {
          color: rgba(232,216,184,.52);
          font-size: 12px;
          font-style: italic;
        }

    .vault {
  position: fixed;

  top: 68px;
  left: 0;
  right: 0;
  bottom: 0;

  width: 100%;
  height: auto;

  margin: 0;
  padding: 0;

  display: flex;
  flex-direction: column;

  overflow: hidden;

  box-sizing: border-box;

  background: rgba(13, 9, 8, 0.96);

  border-top: 1px solid rgba(232, 216, 184, 0.08);

  z-index: 20;
}

       
.vault-head {
  flex: 0 0 auto;

  min-height: 80px;

  padding: 28px 42px;

  display: flex;
  align-items: center;
  justify-content: space-between;

  gap: 40px;

  border-bottom: 1px solid rgba(232, 216, 184, 0.08);

  background:
    linear-gradient(
      90deg,
      rgba(63, 40, 27, 0.25),
      rgba(15, 9, 7, 0.12)
    );
}

.vault-heading h2 {
  margin: 5px 0 4px;

  color: #ead9b7;

  font-family: "Noto Serif Devanagari", Georgia, serif;

  font-size: clamp(34px, 4vw, 50px);

  line-height: 1;

  letter-spacing: -0.02em;
}

        .vault-heading p {
  margin: 9px 0 0;

  max-width: 620px;

  color: rgba(232, 216, 184, 0.40);

  font-family: "Space Mono", monospace;

  font-size: 9px;

  line-height: 1.6;
}

       .vault-head input {
  flex: 0 0 340px;

  width: 340px;

  height: 44px;

  padding: 0 18px;

  border: 1px solid rgba(232, 216, 184, 0.14);

  border-radius: 999px;

  outline: none;

  color: #ead9b7;

  background: rgba(0, 0, 0, 0.28);

  font-family: "Space Mono", monospace;

  font-size: 10px;

  transition:
    border-color 0.2s ease,
    background 0.2s ease;
}

       .vault-head input:focus {
  border-color: rgba(200, 156, 96, 0.60);

  background: rgba(0, 0, 0, 0.40);
}

        .filter-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 12px;
          color: rgba(255,255,255,.32);
          font: 9px/1 monospace;
          letter-spacing: .25em;
        }

        .filter-reset,
        .filter-chip {
          border: 1px solid rgba(255,255,255,.10);
          background: rgba(255,255,255,.035);
          color: rgba(255,255,255,.52);
          border-radius: 999px;
          cursor: pointer;
          transition: .2s ease;
          font: 9px/1 monospace;
          letter-spacing: .12em;
        }

        .filter-reset {
          padding: 7px 13px;
        }

        .filter-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 7px;
          margin-bottom: 9px;
        }

        .filter-label {
          min-width: 58px;
          color: #B88952;
          font: 8px/1 monospace;
          letter-spacing: .18em;
        }

        .filter-chip {
          padding: 8px 13px;
        }

        .filter-chip:hover,
        .filter-reset:hover,
        .filter-chip.active,
        .filter-reset.active {
          background: #B88952;
          border-color: #B88952;
          color: #100c09;
        }

        .filter-count {
          margin-top: 10px;
          color: rgba(255,255,255,.22);
          font: 8px/1 monospace;
          letter-spacing: .16em;
        }

       .song-list {
  flex: 1;
  min-height: 0;

  overflow-y: auto;

  padding: 0 20px 150px;

  box-sizing: border-box;
}
}

        .song-row {
          width: 100%;
          display: grid;
          grid-template-columns: 50px 1fr 180px;
          align-items: center;
          text-align: left;
          gap: 10px;
          padding: 12px;
          border: 0;
          border-bottom: 1px solid rgba(232,216,184,.07);
          background: transparent;
          color: var(--cream);
          cursor: pointer;
        }
          .song-filters {
  flex: 0 0 auto;

  width: 100%;

  padding: 13px 24px 12px;

  box-sizing: border-box;

  border-bottom: 1px solid rgba(232, 216, 184, 0.07);

  background: rgba(12, 8, 7, 0.55);
}
  .filter-title {
  display: flex;

  align-items: center;

  justify-content: space-between;

  margin-bottom: 10px;

  color: rgba(232, 216, 184, 0.32);

  font-family: "Space Mono", monospace;

  font-size: 8px;

  letter-spacing: 0.22em;
}

.filter-reset {
  padding: 7px 15px;

  border: 1px solid rgba(232, 216, 184, 0.14);

  border-radius: 999px;

  background: rgba(255, 255, 255, 0.03);

  color: rgba(232, 216, 184, 0.55);

  font-family: "Space Mono", monospace;

  font-size: 8px;

  letter-spacing: 0.10em;

  cursor: pointer;

  transition: 0.2s ease;
}

.filter-reset.active,
.filter-reset:hover {
  color: #15100c;

  background: #c89c60;

  border-color: #c89c60;
}

.filter-controls {
  display: flex;

  align-items: center;

  gap: 28px;

  width: 100%;

  white-space: nowrap;
}

.filter-group {
  display: flex;

  align-items: center;

  gap: 9px;
}

.filter-label {
  color: #b88952;

  font-family: "Space Mono", monospace;

  font-size: 8px;

  letter-spacing: 0.16em;
}

.filter-options {
  display: flex;

  align-items: center;

  gap: 7px;
}

.filter-chip {
  padding: 7px 14px;

  border: 1px solid rgba(232, 216, 184, 0.12);

  border-radius: 999px;

  background: rgba(255, 255, 255, 0.025);

  color: rgba(232, 216, 184, 0.52);

  font-family: "Space Mono", monospace;

  font-size: 8px;

  letter-spacing: 0.08em;

  cursor: pointer;

  transition:
    background 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease;
}

.filter-chip:hover,
.filter-chip.active {
  color: #17110c;

  background: #c89c60;

  border-color: #c89c60;
}

.filter-count {
  margin-top: 8px;

  color: rgba(232, 216, 184, 0.22);

  font-family: "Space Mono", monospace;

  font-size: 7px;

  letter-spacing: 0.14em;
}

/* =========================================
   SONG LIST
========================================= */

.song-list {
  flex: 1;

  min-height: 0;

  overflow-y: auto;

  padding: 0 20px 150px;

  scrollbar-width: thin;

  scrollbar-color: rgba(184, 137, 82, 0.55) transparent;
}

.song-list::-webkit-scrollbar {
  width: 5px;
}

.song-list::-webkit-scrollbar-track {
  background: transparent;
}

.song-list::-webkit-scrollbar-thumb {
  background: rgba(184, 137, 82, 0.55);

  border-radius: 999px;
}

/* =========================================
   MOBILE
========================================= */

@media (max-width: 700px) {

  .vault-head {
    padding: 24px;

    align-items: flex-start;

    flex-direction: column;

    gap: 18px;
  }

  .vault-head input {
    width: 100%;

    flex: 0 0 auto;
  }

  .filter-controls {
    gap: 15px;

    overflow-x: auto;

    padding-bottom: 3px;
  }

  .filter-group {
    flex-shrink: 0;
  }
}

@media (max-width: 600px) {

  .vault-heading h2 {
    font-size: 34px;
  }

  .song-filters {
    padding: 12px 14px;
  }

  .filter-controls {
    flex-direction: column;

    align-items: flex-start;

    gap: 10px;
  }

  .filter-group {
    width: 100%;
  }

  .filter-options {
    overflow-x: auto;

    max-width: 100%;
  }
}

        .song-row:hover { background: rgba(184,137,82,.09); }
        .song-row.selected { background: rgba(184,137,82,.19); }

        .song-number {
          color: var(--amber);
          font: 10px "Space Mono", monospace;
        }

        .song-meta {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .song-meta strong {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-size: 13px;
        }

        .song-meta small,
        .song-station {
          color: rgba(232,216,184,.42);
          font: 9px "Space Mono", monospace;
        }

        .song-station { text-align: right; }

        .player-dock {
          position: fixed;
          z-index: 50;
          left: 0;
          right: 0;
          bottom: 22px;
          display: flex;
          justify-content: center;
          padding: 0 20px;
          pointer-events: none;
        }

        .player-bar {
          pointer-events: auto;
          width: min(800px, 100%);
          min-height: 112px;
          display: flex;
          align-items: center;
          gap: 18px;
          padding: 15px 22px;
          border: 1px solid rgba(232,216,184,.16);
          border-radius: 42px;
          background: rgba(40,24,19,.91);
          backdrop-filter: blur(24px);
          -webkit-backdrop-filter: blur(24px);
          box-shadow:
            0 25px 70px rgba(0,0,0,.6),
            inset 0 1px 0 rgba(255,255,255,.035);
        }

        .album-art {
          flex: 0 0 68px;
          width: 68px;
          height: 68px;
          border: 2px solid rgba(232,216,184,.18);
          border-radius: 50%;
          background:
            radial-gradient(circle at center, #d1b477 0 8%, #38271d 9% 15%, #17100d 16% 48%, #8c633e 49% 51%, #17100d 52%);
          color: #e8d8b8;
          cursor: pointer;
          box-shadow: 0 8px 25px rgba(0,0,0,.5);
        }

        .album-art span { font-size: 20px; }

        .album-art.spinning { animation: spin 20s linear infinite; }

        .track-info {
          min-width: 0;
          flex: 1;
        }

        .track-title {
          font-size: 15px;
          font-weight: 700;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .track-artist {
          margin-top: 4px;
          color: rgba(232,216,184,.52);
          font: 9px "Space Mono", monospace;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .progress-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 10px;
        }

        .progress-track {
          appearance: none;
          flex: 1;
          height: 4px;
          border: 0;
          border-radius: 999px;
          padding: 0;
          background: rgba(232,216,184,.18);
          cursor: pointer;
          overflow: hidden;
          text-align: left;
        }

        .progress-track span {
          display: block;
          height: 100%;
          border-radius: inherit;
          background: #e8d8b8;
          transition: width .2s linear;
        }

        .time {
          min-width: 70px;
          color: rgba(232,216,184,.42);
          font: 8px "Space Mono", monospace;
        }

        .player-controls {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .control-btn,
        .expanded-controls button {
          border: 0;
          background: transparent;
          color: rgba(232,216,184,.62);
          cursor: pointer;
          font-size: 17px;
          transition: .2s ease;
        }

        .control-btn:hover,
        .expanded-controls button:hover { color: #fff0d0; transform: scale(1.06); }

        .play-btn {
          width: 58px;
          height: 58px;
          border: 0;
          border-radius: 50%;
          background: #e8d8b8;
          color: #241713;
          cursor: pointer;
          font-size: 20px;
          display: grid;
          place-items: center;
          box-shadow: 0 8px 30px rgba(0,0,0,.4);
          transition: .2s ease;
        }

        .play-btn:hover { transform: scale(1.06); }

        .volume-control {
          display: flex;
          align-items: center;
          gap: 7px;
          color: rgba(232,216,184,.6);
        }

        .volume-control input {
          width: 75px;
          accent-color: #e8d8b8;
        }

        .player-minimize-btn {
          flex: 0 0 auto;
          width: 32px;
          height: 32px;
          display: grid;
          place-items: center;
          border: 1px solid rgba(232,216,184,.14);
          border-radius: 50%;
          background: rgba(0,0,0,.16);
          color: rgba(232,216,184,.62);
          cursor: pointer;
          font: 15px "Space Mono", monospace;
          transition: .2s ease;
        }

        .player-minimize-btn:hover {
          color: #241713;
          background: #e8d8b8;
          border-color: #e8d8b8;
        }

        .player-dock.minimized {
          bottom: 14px;
        }

        .player-mini-bar {
          pointer-events: auto;
          width: min(460px, calc(100vw - 32px));
          min-height: 62px;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 10px;
          border: 1px solid rgba(232,216,184,.16);
          border-radius: 22px;
          background: rgba(38,23,18,.94);
          backdrop-filter: blur(22px);
          -webkit-backdrop-filter: blur(22px);
          box-shadow: 0 18px 50px rgba(0,0,0,.58);
        }

        .player-mini-art {
          flex: 0 0 42px;
          width: 42px;
          height: 42px;
          display: grid;
          place-items: center;
          border: 1px solid rgba(184,137,82,.4);
          border-radius: 50%;
          background:
            radial-gradient(circle at center,
              #d1b477 0 8%,
              #38271d 9% 15%,
              #17100d 16% 48%,
              #8c633e 49% 51%,
              #17100d 52%);
          color: #e8d8b8;
          cursor: pointer;
        }

        .player-mini-art span {
          font-size: 16px;
        }

        .player-mini-info {
          min-width: 0;
          flex: 1;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .player-mini-info strong {
          color: #ead9b7;
          font: 700 11px "Space Mono", monospace;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .player-mini-info small {
          color: rgba(232,216,184,.42);
          font: 8px "Space Mono", monospace;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .player-mini-prev,
        .player-mini-next,
        .player-expand-btn {
          flex: 0 0 auto;
          width: 30px;
          height: 30px;
          display: grid;
          place-items: center;
          border: 0;
          background: transparent;
          color: rgba(232,216,184,.62);
          cursor: pointer;
          font-size: 13px;
          transition: .2s ease;
        }

        .player-mini-prev:hover,
        .player-mini-next:hover,
        .player-expand-btn:hover {
          color: #f2dfba;
          transform: scale(1.08);
        }

        .player-mini-play {
          flex: 0 0 auto;
          width: 38px;
          height: 38px;
          display: grid;
          place-items: center;
          border: 0;
          border-radius: 50%;
          background: #e8d8b8;
          color: #241713;
          cursor: pointer;
          font-size: 14px;
          box-shadow: 0 6px 20px rgba(0,0,0,.35);
        }

        .player-mini-play:hover {
          transform: scale(1.04);
        }

        .expanded-player {
          position: fixed;
          inset: 0;
          z-index: 100;
          display: grid;
          place-items: center;
          overflow: hidden;
        }

        .expanded-bg {
          position: absolute;
          inset: -25px;
          background-size: cover;
          background-position: center;
          filter: blur(8px) saturate(.75);
        }

        .expanded-content {
          position: relative;
          z-index: 2;
          width: min(600px, 90%);
          text-align: center;
          padding: 30px;
        }

        .expanded-art {
          width: 220px;
          height: 220px;
          margin: 0 auto 28px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background:
            radial-gradient(circle at center, #d1b477 0 8%, #38271d 9% 15%, #17100d 16% 48%, #8c633e 49% 51%, #17100d 52%);
          border: 3px solid rgba(232,216,184,.2);
          box-shadow: 0 30px 100px rgba(0,0,0,.6);
          font-size: 48px;
        }

        .expanded-content h2 {
          margin: 12px 0 5px;
          font-size: clamp(24px, 4vw, 40px);
        }

        .expanded-content > p:not(.memory-quote) {
          margin: 0;
          color: var(--amber);
        }

        .expanded-progress {
          height: 5px;
          margin-top: 30px;
          border-radius: 999px;
          background: rgba(232,216,184,.2);
          cursor: pointer;
          overflow: hidden;
        }

        .expanded-progress span {
          display: block;
          height: 100%;
          background: var(--cream);
        }

        .expanded-times {
          display: flex;
          justify-content: space-between;
          margin-top: 8px;
          color: rgba(232,216,184,.5);
          font: 9px "Space Mono", monospace;
        }

        .expanded-controls {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 30px;
          margin-top: 28px;
        }

        .expanded-controls button {
          font-size: 23px;
        }

        .expanded-controls .expanded-play {
          width: 68px;
          height: 68px;
          border-radius: 50%;
          background: var(--cream);
          color: #241713;
          font-size: 24px;
        }

        .memory-quote {
          margin-top: 35px !important;
          color: rgba(232,216,184,.58) !important;
          font-style: italic;
        }

        .close-expanded {
          position: absolute;
          z-index: 5;
          top: 25px;
          right: 30px;
          width: 42px;
          height: 42px;
          border-radius: 50%;
          border: 1px solid var(--line);
          background: rgba(20,14,12,.55);
          color: var(--cream);
          cursor: pointer;
          font-size: 25px;
        }

        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(184,137,82,.55);
          border-radius: 999px;
        }

        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        @media (max-width: 900px) {
          .top-center { display: none; }
          .station-grid { grid-template-columns: 1fr; }
          .player-bar { border-radius: 30px; }
          .volume-control { display: none; }
          .player-controls { gap: 7px; }
          .control-btn { font-size: 14px; }
        }

        .install-btn {
          color: #f0dfbd !important;
          border-color: rgba(184,137,82,.42) !important;
          background: rgba(184,137,82,.12) !important;
        }

        .install-btn:hover {
          background: rgba(184,137,82,.24) !important;
          border-color: rgba(200,156,96,.7) !important;
        }

        .home-install-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-top: 18px;
          padding: 10px 16px;
          border: 1px solid rgba(184,137,82,.45);
          border-radius: 999px;
          background: rgba(20,14,12,.42);
          color: #ead9b7;
          font: 9px "Space Mono", monospace;
          letter-spacing: .14em;
          cursor: pointer;
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
        }

        .home-install-btn:hover {
          background: rgba(184,137,82,.15);
          border-color: rgba(200,156,96,.75);
        }

        @media (max-width: 640px) {
          .topbar { padding: 12px; }
          .glass-btn { padding: 6px 8px; font-size: 9px; }
          .clock-pill { padding: 6px 8px; }
          .main-content { padding: 15px 12px 160px; }
          .hero { min-height: 43vh; }
          .hero-eyebrow { font-size: 8px; letter-spacing: .2em; }
          .hero-line { font-size: 13px; }
          .hero-subline { font-size: 7px; letter-spacing: .12em; }
          .now-playing { margin-top: 20px; }
          .player-dock { bottom: 10px; padding: 0 8px; }
          .player-bar {
            min-height: 86px;
            padding: 10px 12px;
            gap: 10px;
            border-radius: 27px;
          }
          .album-art { flex-basis: 52px; width: 52px; height: 52px; }
          .track-artist { font-size: 7px; }
          .time { display: none; }
          .progress-wrap { margin-top: 7px; }
          .play-btn { width: 48px; height: 48px; font-size: 16px; }
          .control-btn { display: none; }
          .vault-head { flex-direction: column; align-items: stretch; }
          .song-row { grid-template-columns: 38px 1fr; }
          .song-station { display: none; }
          .expanded-art { width: 170px; height: 170px; }
        }
      `}</style>
    </div>
  );
}
