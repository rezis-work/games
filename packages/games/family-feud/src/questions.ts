import { EXTRA_FAST_MONEY_QUESTIONS, EXTRA_MAIN_SURVEY_QUESTIONS } from "./questionsExtra.js";
import { EXTRA_MAIN_SURVEY_QUESTIONS_2 } from "./questionsExtra2.js";

export interface SurveyAnswer {
  readonly id: string;
  readonly label: string;
  readonly points: number;
  readonly aliases: readonly string[];
}

export interface SurveyQuestion {
  readonly id: string;
  readonly category: string;
  readonly prompt: string;
  readonly answers: readonly SurveyAnswer[];
}

const CORE_MAIN_SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  {
    id: "q_morning_first",
    category: "Everyday Life",
    prompt: "Name something most people do first thing in the morning.",
    answers: [
      {
        id: "a1",
        label: "Brush Teeth",
        points: 32,
        aliases: ["brush", "teeth", "toothbrush", "wash mouth", "floss"],
      },
      {
        id: "a2",
        label: "Check Phone",
        points: 24,
        aliases: [
          "phone",
          "smartphone",
          "mobile",
          "text",
          "messages",
          "social media",
          "alarm",
          "scroll",
        ],
      },
      {
        id: "a3",
        label: "Drink Coffee",
        points: 19,
        aliases: ["coffee", "tea", "caffeine", "espresso", "latte", "brew"],
      },
      {
        id: "a4",
        label: "Use Bathroom",
        points: 13,
        aliases: ["bathroom", "toilet", "pee", "restroom", "washroom", "wc"],
      },
      {
        id: "a5",
        label: "Take a Shower",
        points: 7,
        aliases: ["shower", "bath", "wash face", "wash up", "bathe"],
      },
      {
        id: "a6",
        label: "Eat Breakfast",
        points: 5,
        aliases: ["breakfast", "eat", "food", "cereal", "eggs"],
      },
    ],
  },
  {
    id: "q_pizza_topping",
    category: "Food & Drink",
    prompt: "Name the most popular pizza topping.",
    answers: [
      { id: "a1", label: "Pepperoni", points: 42, aliases: ["pep", "peperoni", "salami"] },
      {
        id: "a2",
        label: "Extra Cheese",
        points: 21,
        aliases: ["cheese", "mozzarella", "cheesy", "parmesan"],
      },
      { id: "a3", label: "Mushrooms", points: 14, aliases: ["mushroom", "shrooms", "fungi"] },
      {
        id: "a4",
        label: "Sausage",
        points: 10,
        aliases: ["italian sausage", "meat", "ham", "bacon"],
      },
      { id: "a5", label: "Onions", points: 7, aliases: ["onion", "red onion"] },
      {
        id: "a6",
        label: "Peppers",
        points: 6,
        aliases: ["pepper", "bell pepper", "green pepper", "jalapeno", "olives", "pineapple"],
      },
    ],
  },
  {
    id: "q_beach_bring",
    category: "Travel",
    prompt: "Name something you always pack for a trip to the beach.",
    answers: [
      { id: "a1", label: "Towel", points: 31, aliases: ["beach towel", "towels", "blanket"] },
      {
        id: "a2",
        label: "Sunscreen",
        points: 27,
        aliases: ["sunblock", "sun screen", "lotion", "spf", "tanning oil"],
      },
      {
        id: "a3",
        label: "Swimsuit",
        points: 18,
        aliases: ["bathing suit", "bikini", "trunks", "swimwear", "shorts"],
      },
      { id: "a4", label: "Sunglasses", points: 11, aliases: ["shades", "glasses", "sun glasses"] },
      {
        id: "a5",
        label: "Umbrella",
        points: 7,
        aliases: ["beach umbrella", "chair", "tent", "shade"],
      },
      {
        id: "a6",
        label: "Water / Drinks",
        points: 6,
        aliases: ["water", "drinks", "cooler", "snacks", "food", "flip flops", "sandals"],
      },
    ],
  },
  {
    id: "q_late_excuse",
    category: "Work & School",
    prompt: "Name a common excuse people give for being late to work or class.",
    answers: [
      {
        id: "a1",
        label: "Traffic",
        points: 39,
        aliases: ["stuck in traffic", "traffic jam", "car accident", "road", "train", "bus"],
      },
      {
        id: "a2",
        label: "Overslept",
        points: 24,
        aliases: ["alarm", "slept in", "alarm didnt go off", "woke up late", "sleep"],
      },
      {
        id: "a3",
        label: "Car Trouble",
        points: 15,
        aliases: ["car", "flat tire", "car broke down", "battery", "gas"],
      },
      {
        id: "a4",
        label: "Sick / Doctor",
        points: 11,
        aliases: ["sick", "doctor", "ill", "appointment", "stomach", "headache", "dentist"],
      },
      {
        id: "a5",
        label: "Kids / Family",
        points: 6,
        aliases: ["kids", "family", "child", "emergency", "school"],
      },
      { id: "a6", label: "Bad Weather", points: 5, aliases: ["weather", "rain", "snow", "storm"] },
    ],
  },
  {
    id: "q_house_lose",
    category: "Everyday Life",
    prompt: "Name something people constantly lose inside their own house.",
    answers: [
      {
        id: "a1",
        label: "Keys",
        points: 34,
        aliases: ["key", "car keys", "house keys", "keychain"],
      },
      {
        id: "a2",
        label: "TV Remote",
        points: 25,
        aliases: ["remote", "remote control", "controller", "clicker"],
      },
      {
        id: "a3",
        label: "Phone",
        points: 19,
        aliases: ["cell phone", "smartphone", "mobile", "iphone", "charger"],
      },
      {
        id: "a4",
        label: "Glasses",
        points: 10,
        aliases: ["eyeglasses", "reading glasses", "sunglasses", "specs"],
      },
      { id: "a5", label: "Wallet", points: 7, aliases: ["purse", "money", "credit card", "id"] },
      {
        id: "a6",
        label: "Socks",
        points: 5,
        aliases: ["sock", "shoes", "earbuds", "airpods", "headphones"],
      },
    ],
  },
  {
    id: "q_pet_popular",
    category: "Animals",
    prompt: "Name a popular household pet.",
    answers: [
      { id: "a1", label: "Dog", points: 45, aliases: ["dogs", "puppy", "pup", "hound", "canine"] },
      { id: "a2", label: "Cat", points: 31, aliases: ["cats", "kitten", "kitty", "feline"] },
      { id: "a3", label: "Fish", points: 10, aliases: ["goldfish", "fishes", "betta", "aquarium"] },
      { id: "a4", label: "Bird", points: 6, aliases: ["parrot", "parakeet", "canary", "birds"] },
      {
        id: "a5",
        label: "Hamster",
        points: 5,
        aliases: ["guinea pig", "gerbil", "mouse", "rat", "rodent"],
      },
      { id: "a6", label: "Rabbit", points: 3, aliases: ["bunny", "turtle", "snake", "lizard"] },
    ],
  },
  {
    id: "q_movie_snack",
    category: "Entertainment",
    prompt: "Name something people buy at a movie theater concession stand.",
    answers: [
      {
        id: "a1",
        label: "Popcorn",
        points: 48,
        aliases: ["pop corn", "buttered popcorn", "kettle corn"],
      },
      {
        id: "a2",
        label: "Soda / Drink",
        points: 22,
        aliases: ["soda", "coke", "cola", "drink", "pepsi", "slushie", "icee", "water"],
      },
      {
        id: "a3",
        label: "Candy",
        points: 16,
        aliases: ["chocolate", "m&ms", "skittles", "gummy", "sweets", "twizzlers", "raisinets"],
      },
      { id: "a4", label: "Nachos", points: 8, aliases: ["nacho", "chips", "cheese nachos"] },
      { id: "a5", label: "Hot Dog", points: 4, aliases: ["hotdog", "pretzel", "pizza"] },
      { id: "a6", label: "Ice Cream", points: 2, aliases: ["icecream", "dippin dots"] },
    ],
  },
  {
    id: "q_lottery_win",
    category: "Lifestyle",
    prompt: "Name the first thing someone buys if they win the lottery.",
    answers: [
      {
        id: "a1",
        label: "House / Mansion",
        points: 38,
        aliases: ["house", "home", "mansion", "real estate", "apartment", "villa"],
      },
      {
        id: "a2",
        label: "Luxury Car",
        points: 27,
        aliases: ["car", "cars", "ferrari", "lamborghini", "sports car", "vehicle", "truck"],
      },
      {
        id: "a3",
        label: "Vacation / Travel",
        points: 14,
        aliases: ["vacation", "travel", "trip", "holiday", "flight", "island", "cruise"],
      },
      {
        id: "a4",
        label: "Pay Off Debt",
        points: 10,
        aliases: ["debt", "bills", "mortgage", "loans", "pay debt"],
      },
      { id: "a5", label: "Boat / Yacht", points: 6, aliases: ["boat", "yacht", "jet", "plane"] },
      {
        id: "a6",
        label: "Jewelry / Clothes",
        points: 5,
        aliases: ["jewelry", "watch", "clothes", "rolex", "diamonds", "gifts"],
      },
    ],
  },
  {
    id: "q_phone_app",
    category: "Technology",
    prompt: "Name an app almost everyone has on their smartphone.",
    answers: [
      { id: "a1", label: "Instagram", points: 25, aliases: ["insta", "ig"] },
      {
        id: "a2",
        label: "WhatsApp / Messages",
        points: 21,
        aliases: ["whatsapp", "messages", "text", "imessage", "telegram", "messenger"],
      },
      { id: "a3", label: "YouTube", points: 17, aliases: ["yt", "video"] },
      {
        id: "a4",
        label: "Google Maps",
        points: 13,
        aliases: ["maps", "gps", "waze", "apple maps", "navigation"],
      },
      { id: "a5", label: "TikTok", points: 11, aliases: ["tik tok"] },
      {
        id: "a6",
        label: "Facebook",
        points: 8,
        aliases: ["fb", "meta", "snapchat", "twitter", "x"],
      },
      {
        id: "a7",
        label: "Spotify / Music",
        points: 5,
        aliases: ["spotify", "music", "apple music", "gmail", "email", "weather", "calculator"],
      },
    ],
  },
  {
    id: "q_superpower",
    category: "Pop Culture",
    prompt: "Name a superpower people wish they had.",
    answers: [
      { id: "a1", label: "Flying", points: 36, aliases: ["fly", "flight", "soar"] },
      {
        id: "a2",
        label: "Invisibility",
        points: 25,
        aliases: ["invisible", "turn invisible", "disappear"],
      },
      {
        id: "a3",
        label: "Mind Reading",
        points: 15,
        aliases: ["telepathy", "read minds", "mind reader", "thoughts"],
      },
      {
        id: "a4",
        label: "Teleportation",
        points: 10,
        aliases: ["teleport", "instant travel", "blink"],
      },
      {
        id: "a5",
        label: "Super Strength",
        points: 8,
        aliases: ["strength", "strong", "invincible", "immortality"],
      },
      {
        id: "a6",
        label: "Time Travel",
        points: 6,
        aliases: ["time", "stop time", "freeze time", "super speed", "speed"],
      },
    ],
  },
  {
    id: "q_fast_food",
    category: "Food & Drink",
    prompt: "Name a famous fast food restaurant.",
    answers: [
      {
        id: "a1",
        label: "McDonald's",
        points: 43,
        aliases: ["mcdonalds", "mcd", "mickey ds", "mac donalds"],
      },
      { id: "a2", label: "Burger King", points: 18, aliases: ["bk", "burgerking"] },
      {
        id: "a3",
        label: "KFC",
        points: 14,
        aliases: ["kentucky fried chicken", "popeyes", "chick fil a", "chickfila"],
      },
      { id: "a4", label: "Wendy's", points: 10, aliases: ["wendys"] },
      { id: "a5", label: "Taco Bell", points: 8, aliases: ["tacobell"] },
      {
        id: "a6",
        label: "Subway",
        points: 7,
        aliases: ["dominos", "pizza hut", "starbucks", "dunkin"],
      },
    ],
  },
  {
    id: "q_sleep_cant",
    category: "Everyday Life",
    prompt: "Name something people do when they can't fall asleep.",
    answers: [
      {
        id: "a1",
        label: "Scroll on Phone",
        points: 31,
        aliases: ["phone", "scroll", "instagram", "tiktok", "text", "browse"],
      },
      {
        id: "a2",
        label: "Watch TV / Netflix",
        points: 24,
        aliases: ["tv", "watch tv", "netflix", "movie", "youtube", "television"],
      },
      { id: "a3", label: "Read a Book", points: 16, aliases: ["read", "book", "magazine"] },
      {
        id: "a4",
        label: "Count Sheep",
        points: 12,
        aliases: ["sheep", "count", "meditate", "breathe"],
      },
      {
        id: "a5",
        label: "Drink Water / Tea",
        points: 9,
        aliases: ["water", "tea", "milk", "warm milk", "eat", "snack", "chamomile"],
      },
      {
        id: "a6",
        label: "Listen to Music",
        points: 8,
        aliases: ["music", "podcast", "white noise", "toss and turn", "melatonin"],
      },
    ],
  },
  {
    id: "q_airport_annoying",
    category: "Travel",
    prompt: "Name the most annoying thing about flying on an airplane.",
    answers: [
      {
        id: "a1",
        label: "Delays / Cancellations",
        points: 30,
        aliases: ["delay", "delays", "delayed", "cancelled", "waiting", "late"],
      },
      {
        id: "a2",
        label: "Crying Baby",
        points: 23,
        aliases: ["baby", "crying", "kids", "children", "screaming"],
      },
      {
        id: "a3",
        label: "Cramped Seats / Legroom",
        points: 19,
        aliases: [
          "legroom",
          "small seats",
          "tight",
          "cramped",
          "no space",
          "middle seat",
          "uncomfortable",
          "reclining",
        ],
      },
      {
        id: "a4",
        label: "Security Lines",
        points: 13,
        aliases: ["security", "tsa", "lines", "check in", "customs", "boarding"],
      },
      {
        id: "a5",
        label: "Lost Luggage",
        points: 8,
        aliases: ["luggage", "bags", "baggage", "suitcase"],
      },
      {
        id: "a6",
        label: "Turbulence",
        points: 7,
        aliases: ["bumpy", "ear popping", "ears", "bad food", "food", "rude passengers"],
      },
    ],
  },
  {
    id: "q_fridge_always",
    category: "Food & Drink",
    prompt: "Name something almost always found inside a refrigerator.",
    answers: [
      { id: "a1", label: "Milk", points: 32, aliases: ["dairy", "almond milk", "oat milk"] },
      { id: "a2", label: "Eggs", points: 23, aliases: ["egg"] },
      {
        id: "a3",
        label: "Butter / Cheese",
        points: 17,
        aliases: ["butter", "cheese", "margarine"],
      },
      {
        id: "a4",
        label: "Ketchup / Condiments",
        points: 12,
        aliases: ["ketchup", "mustard", "mayo", "mayonnaise", "sauce", "condiments"],
      },
      {
        id: "a5",
        label: "Water / Drinks",
        points: 9,
        aliases: ["water", "juice", "soda", "beer", "orange juice"],
      },
      {
        id: "a6",
        label: "Leftovers / Vegetables",
        points: 7,
        aliases: ["leftovers", "vegetables", "veggies", "fruit", "meat", "yogurt"],
      },
    ],
  },
  {
    id: "q_sport_popular",
    category: "Sports",
    prompt: "Name a sport played with a ball.",
    answers: [
      {
        id: "a1",
        label: "Football / Soccer",
        points: 34,
        aliases: ["football", "soccer", "futbol"],
      },
      { id: "a2", label: "Basketball", points: 25, aliases: ["bball", "hoops", "nba"] },
      { id: "a3", label: "Tennis", points: 14, aliases: ["ping pong", "table tennis"] },
      { id: "a4", label: "Baseball", points: 11, aliases: ["softball", "cricket"] },
      { id: "a5", label: "Volleyball", points: 9, aliases: ["beach volleyball"] },
      { id: "a6", label: "Golf", points: 7, aliases: ["bowling", "rugby", "billiards", "pool"] },
    ],
  },
  {
    id: "q_wedding_see",
    category: "Celebrations",
    prompt: "Name something you are guaranteed to see at a wedding.",
    answers: [
      {
        id: "a1",
        label: "Bride & Groom",
        points: 29,
        aliases: ["bride", "groom", "couple", "wedding dress", "dress", "white dress"],
      },
      {
        id: "a2",
        label: "Wedding Cake",
        points: 24,
        aliases: ["cake", "food", "champagne", "drinks"],
      },
      {
        id: "a3",
        label: "Flowers / Bouquet",
        points: 17,
        aliases: ["flowers", "bouquet", "roses"],
      },
      { id: "a4", label: "Rings", points: 13, aliases: ["ring", "wedding ring", "diamond"] },
      {
        id: "a5",
        label: "Dancing / Music",
        points: 10,
        aliases: ["dancing", "dance", "music", "dj", "band"],
      },
      {
        id: "a6",
        label: "Tears / Crying",
        points: 7,
        aliases: ["crying", "tears", "photographer", "photos", "gifts", "priest", "drunk uncle"],
      },
    ],
  },
  {
    id: "q_car_glovebox",
    category: "Everyday Life",
    prompt: "Name something people keep in their car's glove compartment.",
    answers: [
      {
        id: "a1",
        label: "Registration / Insurance",
        points: 36,
        aliases: [
          "registration",
          "insurance",
          "papers",
          "documents",
          "license",
          "manual",
          "owners manual",
        ],
      },
      {
        id: "a2",
        label: "Napkins / Tissues",
        points: 22,
        aliases: ["napkins", "tissues", "kleenex", "paper towels", "wipes"],
      },
      { id: "a3", label: "Sunglasses", points: 14, aliases: ["glasses", "shades"] },
      {
        id: "a4",
        label: "Pen / Notepad",
        points: 11,
        aliases: ["pen", "pencil", "paper", "notepad"],
      },
      {
        id: "a5",
        label: "Flashlight",
        points: 9,
        aliases: ["light", "charger", "phone charger", "cable", "aux"],
      },
      {
        id: "a6",
        label: "Spare Change / Gum",
        points: 8,
        aliases: ["coins", "change", "money", "gum", "mints", "first aid", "tire gauge"],
      },
    ],
  },
  {
    id: "q_school_subject",
    category: "Work & School",
    prompt: "Name a school subject students complain about most.",
    answers: [
      {
        id: "a1",
        label: "Math",
        points: 46,
        aliases: ["mathematics", "algebra", "calculus", "geometry", "maths"],
      },
      {
        id: "a2",
        label: "Science / Chemistry",
        points: 20,
        aliases: ["science", "chemistry", "physics", "biology"],
      },
      { id: "a3", label: "History", points: 14, aliases: ["social studies", "geography"] },
      {
        id: "a4",
        label: "English / Literature",
        points: 11,
        aliases: ["english", "literature", "reading", "writing", "grammar", "essays"],
      },
      {
        id: "a5",
        label: "Foreign Language",
        points: 5,
        aliases: ["spanish", "french", "german", "language", "latin"],
      },
      {
        id: "a6",
        label: "Gym / P.E.",
        points: 4,
        aliases: ["gym", "pe", "physical education", "sports"],
      },
    ],
  },
  {
    id: "q_breakfast_food",
    category: "Food & Drink",
    prompt: "Name a classic breakfast food.",
    answers: [
      {
        id: "a1",
        label: "Eggs",
        points: 34,
        aliases: ["egg", "omelette", "scrambled eggs", "fried eggs"],
      },
      {
        id: "a2",
        label: "Pancakes",
        points: 22,
        aliases: ["pancake", "waffles", "waffle", "french toast", "crepes"],
      },
      { id: "a3", label: "Bacon", points: 17, aliases: ["sausage", "ham"] },
      { id: "a4", label: "Cereal", points: 12, aliases: ["oatmeal", "granola", "porridge"] },
      {
        id: "a5",
        label: "Toast / Bread",
        points: 9,
        aliases: ["toast", "bread", "bagel", "croissant", "muffin"],
      },
      {
        id: "a6",
        label: "Fruit / Yogurt",
        points: 6,
        aliases: ["fruit", "banana", "yogurt", "hashbrowns", "potatoes"],
      },
    ],
  },
  {
    id: "q_fear_common",
    category: "Psychology",
    prompt: "Name something many people are afraid of.",
    answers: [
      {
        id: "a1",
        label: "Spiders / Bugs",
        points: 29,
        aliases: ["spiders", "spider", "bugs", "insects", "cockroaches"],
      },
      { id: "a2", label: "Heights", points: 24, aliases: ["height", "falling", "high places"] },
      { id: "a3", label: "Snakes", points: 17, aliases: ["snake", "reptiles"] },
      {
        id: "a4",
        label: "The Dark",
        points: 11,
        aliases: ["dark", "darkness", "ghosts", "monsters"],
      },
      {
        id: "a5",
        label: "Flying",
        points: 10,
        aliases: ["planes", "airplanes", "flying", "clowns", "sharks"],
      },
      {
        id: "a6",
        label: "Public Speaking",
        points: 9,
        aliases: [
          "speaking",
          "death",
          "dying",
          "needles",
          "dentist",
          "tight spaces",
          "claustrophobia",
        ],
      },
    ],
  },
  {
    id: "q_holiday_gift",
    category: "Celebrations",
    prompt: "Name a gift people often receive on their birthday or holidays.",
    answers: [
      {
        id: "a1",
        label: "Money / Gift Card",
        points: 31,
        aliases: ["money", "cash", "gift card", "giftcard", "voucher"],
      },
      {
        id: "a2",
        label: "Clothes / Socks",
        points: 24,
        aliases: ["clothes", "shirt", "sweater", "socks", "shoes", "jacket"],
      },
      {
        id: "a3",
        label: "Perfume / Cologne",
        points: 15,
        aliases: ["perfume", "cologne", "fragrance", "makeup", "candle"],
      },
      {
        id: "a4",
        label: "Jewelry / Watch",
        points: 12,
        aliases: ["jewelry", "watch", "necklace", "ring", "bracelet"],
      },
      {
        id: "a5",
        label: "Electronics / Phone",
        points: 10,
        aliases: ["electronics", "phone", "headphones", "video games", "games", "toys"],
      },
      {
        id: "a6",
        label: "Flowers / Chocolate",
        points: 8,
        aliases: ["flowers", "chocolate", "candy", "book", "books", "wine", "mug"],
      },
    ],
  },
  {
    id: "q_restaurant_tip",
    category: "Lifestyle",
    prompt: "Name something that ruins a dinner at a restaurant.",
    answers: [
      {
        id: "a1",
        label: "Bad / Cold Food",
        points: 33,
        aliases: [
          "bad food",
          "cold food",
          "food",
          "hair in food",
          "undercooked",
          "burnt",
          "wrong order",
        ],
      },
      {
        id: "a2",
        label: "Rude / Slow Service",
        points: 29,
        aliases: [
          "bad service",
          "rude waiter",
          "slow service",
          "service",
          "waiter",
          "server",
          "long wait",
        ],
      },
      {
        id: "a3",
        label: "Noisy / Loud Guests",
        points: 16,
        aliases: ["loud", "noise", "crying baby", "kids", "rude people", "annoying"],
      },
      {
        id: "a4",
        label: "Dirty Table / Bugs",
        points: 11,
        aliases: ["dirty", "bugs", "roaches", "unclean", "messy", "smell"],
      },
      {
        id: "a5",
        label: "Expensive Bill",
        points: 6,
        aliases: ["expensive", "price", "overpriced", "high bill", "cost"],
      },
      {
        id: "a6",
        label: "Argument / Bad Date",
        points: 5,
        aliases: ["argument", "fight", "bad company", "spilled drink", "spill"],
      },
    ],
  },
  {
    id: "q_gym_equipment",
    category: "Sports",
    prompt: "Name a piece of equipment you see in a gym.",
    answers: [
      {
        id: "a1",
        label: "Treadmill",
        points: 35,
        aliases: ["running machine", "elliptical", "stairmaster"],
      },
      {
        id: "a2",
        label: "Dumbbells / Weights",
        points: 28,
        aliases: ["dumbbells", "weights", "free weights", "barbell", "kettlebell"],
      },
      { id: "a3", label: "Bench Press", points: 15, aliases: ["bench", "squat rack", "rack"] },
      {
        id: "a4",
        label: "Exercise Bike",
        points: 10,
        aliases: ["bike", "stationary bike", "bicycle", "spin bike"],
      },
      {
        id: "a5",
        label: "Pull-Up Bar",
        points: 6,
        aliases: ["pullup bar", "cable machine", "rowing machine", "rower"],
      },
      {
        id: "a6",
        label: "Yoga Mat / Jump Rope",
        points: 6,
        aliases: ["mat", "yoga mat", "jump rope", "punching bag", "medicine ball"],
      },
    ],
  },
  {
    id: "q_zoo_animal",
    category: "Animals",
    prompt: "Name an animal everyone wants to see at the zoo.",
    answers: [
      { id: "a1", label: "Lion", points: 29, aliases: ["lions"] },
      { id: "a2", label: "Elephant", points: 23, aliases: ["elephants"] },
      {
        id: "a3",
        label: "Monkey / Gorilla",
        points: 18,
        aliases: ["monkey", "monkeys", "gorilla", "chimp", "ape", "orangutan"],
      },
      { id: "a4", label: "Giraffe", points: 13, aliases: ["giraffes"] },
      { id: "a5", label: "Tiger", points: 10, aliases: ["tigers", "cheetah", "leopard"] },
      {
        id: "a6",
        label: "Bear / Panda",
        points: 7,
        aliases: ["bear", "panda", "polar bear", "penguin", "zebra", "hippo"],
      },
    ],
  },
  {
    id: "q_weekend_plan",
    category: "Lifestyle",
    prompt: "Name something people love to do on a lazy Sunday.",
    answers: [
      {
        id: "a1",
        label: "Sleep In / Nap",
        points: 33,
        aliases: ["sleep", "sleep in", "nap", "stay in bed", "rest", "relax"],
      },
      {
        id: "a2",
        label: "Watch TV / Movies",
        points: 27,
        aliases: ["tv", "movies", "netflix", "binge", "watch sports", "football"],
      },
      {
        id: "a3",
        label: "Eat Brunch / Order Food",
        points: 14,
        aliases: ["eat", "brunch", "cook", "order food", "pizza", "bbq"],
      },
      {
        id: "a4",
        label: "Play Video Games",
        points: 10,
        aliases: ["games", "video games", "gaming", "playstation", "xbox"],
      },
      {
        id: "a5",
        label: "Hang With Family / Friends",
        points: 9,
        aliases: ["family", "friends", "hang out", "walk", "park"],
      },
      {
        id: "a6",
        label: "Read / Clean House",
        points: 7,
        aliases: ["read", "book", "clean", "laundry", "chores", "shop"],
      },
    ],
  },
  {
    id: "q_kitchen_appliance",
    category: "Everyday Life",
    prompt: "Name an electrical appliance found in almost every kitchen.",
    answers: [
      { id: "a1", label: "Microwave", points: 30, aliases: ["micro wave"] },
      { id: "a2", label: "Refrigerator", points: 24, aliases: ["fridge", "freezer"] },
      {
        id: "a3",
        label: "Toaster",
        points: 16,
        aliases: ["toaster oven", "air fryer", "airfryer"],
      },
      {
        id: "a4",
        label: "Coffee Maker",
        points: 13,
        aliases: ["coffee machine", "kettle", "electric kettle", "espresso"],
      },
      { id: "a5", label: "Blender", points: 10, aliases: ["mixer", "food processor"] },
      {
        id: "a6",
        label: "Oven / Stove",
        points: 7,
        aliases: ["oven", "stove", "dishwasher", "range"],
      },
    ],
  },
  {
    id: "q_music_instrument",
    category: "Entertainment",
    prompt: "Name a musical instrument people often learn to play.",
    answers: [
      {
        id: "a1",
        label: "Guitar",
        points: 36,
        aliases: ["acoustic guitar", "electric guitar", "bass"],
      },
      { id: "a2", label: "Piano", points: 30, aliases: ["keyboard"] },
      { id: "a3", label: "Drums", points: 14, aliases: ["drum", "drum set", "percussion"] },
      { id: "a4", label: "Violin", points: 10, aliases: ["fiddle", "cello"] },
      {
        id: "a5",
        label: "Flute / Recorder",
        points: 5,
        aliases: ["flute", "recorder", "clarinet"],
      },
      {
        id: "a6",
        label: "Trumpet / Saxophone",
        points: 5,
        aliases: ["trumpet", "saxophone", "sax", "ukulele", "harmonica"],
      },
    ],
  },
  {
    id: "q_coffee_shop",
    category: "Food & Drink",
    prompt: "Name something people order at a coffee shop.",
    answers: [
      {
        id: "a1",
        label: "Latte",
        points: 31,
        aliases: ["iced latte", "caramel latte", "vanilla latte"],
      },
      {
        id: "a2",
        label: "Cappuccino",
        points: 22,
        aliases: ["capuccino", "cappucino", "macchiato"],
      },
      {
        id: "a3",
        label: "Black Coffee / Americano",
        points: 19,
        aliases: [
          "coffee",
          "black coffee",
          "americano",
          "espresso",
          "drip",
          "iced coffee",
          "cold brew",
        ],
      },
      {
        id: "a4",
        label: "Tea / Matcha",
        points: 12,
        aliases: ["tea", "chai", "matcha", "green tea", "hot chocolate"],
      },
      {
        id: "a5",
        label: "Croissant / Pastry",
        points: 10,
        aliases: ["croissant", "muffin", "pastry", "donut", "bagel", "cake", "cookie"],
      },
      {
        id: "a6",
        label: "Frappuccino / Smoothie",
        points: 6,
        aliases: ["frappuccino", "frappe", "mocha", "smoothie", "sandwich"],
      },
    ],
  },
  {
    id: "q_party_game",
    category: "Entertainment",
    prompt: "Name a classic game people play with friends at a party or game night.",
    answers: [
      {
        id: "a1",
        label: "Cards / Poker / Uno",
        points: 32,
        aliases: ["cards", "uno", "poker", "blackjack", "durak", "joker", "spades"],
      },
      {
        id: "a2",
        label: "Monopoly",
        points: 22,
        aliases: ["board game", "board games", "risk", "catan"],
      },
      { id: "a3", label: "Charades", points: 16, aliases: ["pictionary", "heads up", "taboo"] },
      {
        id: "a4",
        label: "Trivia / Quiz",
        points: 12,
        aliases: ["trivia", "quiz", "family feud", "jeopardy", "mafia", "among us"],
      },
      {
        id: "a5",
        label: "Truth or Dare",
        points: 10,
        aliases: ["truth", "dare", "never have i ever", "beer pong"],
      },
      {
        id: "a6",
        label: "Chess / Backgammon",
        points: 8,
        aliases: ["chess", "checkers", "backgammon", "dominoes", "jenga", "scrabble", "twister"],
      },
    ],
  },
  {
    id: "q_summer_activity",
    category: "Travel",
    prompt: "Name a favorite summer activity.",
    answers: [
      {
        id: "a1",
        label: "Swimming / Beach",
        points: 39,
        aliases: ["swim", "swimming", "beach", "pool", "ocean", "tanning"],
      },
      {
        id: "a2",
        label: "BBQ / Grilling",
        points: 21,
        aliases: ["bbq", "barbecue", "grilling", "cookout", "picnic"],
      },
      {
        id: "a3",
        label: "Traveling / Road Trip",
        points: 16,
        aliases: ["travel", "vacation", "road trip", "trip"],
      },
      {
        id: "a4",
        label: "Camping / Hiking",
        points: 11,
        aliases: ["camping", "hiking", "fishing", "boating"],
      },
      {
        id: "a5",
        label: "Concerts / Festivals",
        points: 7,
        aliases: ["concert", "festival", "party", "fireworks"],
      },
      {
        id: "a6",
        label: "Eating Ice Cream",
        points: 6,
        aliases: ["ice cream", "sports", "cycling", "biking", "walking"],
      },
    ],
  },
  {
    id: "q_hotel_free",
    category: "Travel",
    prompt: "Name something guests love to take home from a hotel room.",
    answers: [
      {
        id: "a1",
        label: "Shampoo / Soap",
        points: 44,
        aliases: ["shampoo", "soap", "conditioner", "lotion", "toiletries", "body wash"],
      },
      { id: "a2", label: "Slippers", points: 18, aliases: ["hotel slippers", "robe", "bathrobe"] },
      {
        id: "a3",
        label: "Pens / Notepads",
        points: 14,
        aliases: ["pen", "pens", "notepad", "paper", "stationary"],
      },
      { id: "a4", label: "Towels", points: 10, aliases: ["towel", "washcloth"] },
      {
        id: "a5",
        label: "Coffee / Tea Packets",
        points: 8,
        aliases: ["coffee", "tea", "sugar", "water", "snacks"],
      },
      {
        id: "a6",
        label: "Toothbrush / Shower Cap",
        points: 6,
        aliases: ["toothbrush", "toothpaste", "shower cap", "sewing kit", "keycard", "pillow"],
      },
    ],
  },
  {
    id: "q_job_stress",
    category: "Work & School",
    prompt: "Name a job people think is very stressful.",
    answers: [
      {
        id: "a1",
        label: "Doctor / Surgeon",
        points: 31,
        aliases: ["doctor", "surgeon", "nurse", "paramedic", "emt", "medical", "hospital"],
      },
      {
        id: "a2",
        label: "Police Officer",
        points: 22,
        aliases: ["police", "cop", "detective", "security"],
      },
      {
        id: "a3",
        label: "Firefighter",
        points: 16,
        aliases: ["fireman", "fire fighter", "soldier", "military"],
      },
      { id: "a4", label: "Teacher", points: 13, aliases: ["professor", "educator", "principal"] },
      {
        id: "a5",
        label: "Air Traffic Controller / Pilot",
        points: 10,
        aliases: ["pilot", "air traffic controller", "atc"],
      },
      {
        id: "a6",
        label: "Lawyer / CEO",
        points: 8,
        aliases: [
          "lawyer",
          "attorney",
          "ceo",
          "politician",
          "president",
          "chef",
          "programmer",
          "developer",
        ],
      },
    ],
  },
  {
    id: "q_desert_island",
    category: "Pop Culture",
    prompt: "Name something you would want if stranded on a desert island.",
    answers: [
      {
        id: "a1",
        label: "Water / Filter",
        points: 32,
        aliases: ["water", "fresh water", "drinks", "bottle"],
      },
      {
        id: "a2",
        label: "Knife / Machete",
        points: 22,
        aliases: ["knife", "machete", "axe", "tools", "swiss army knife"],
      },
      {
        id: "a3",
        label: "Matches / Lighter",
        points: 18,
        aliases: ["matches", "lighter", "fire", "flint"],
      },
      {
        id: "a4",
        label: "Food / Fishing Rod",
        points: 12,
        aliases: ["food", "fishing rod", "fishing", "snacks"],
      },
      {
        id: "a5",
        label: "Phone / Radio",
        points: 9,
        aliases: ["phone", "satellite phone", "radio", "boat", "raft"],
      },
      {
        id: "a6",
        label: "Tent / Rope",
        points: 7,
        aliases: ["tent", "rope", "blanket", "sunscreen", "friend", "dog", "book"],
      },
    ],
  },
  {
    id: "q_ice_cream",
    category: "Food & Drink",
    prompt: "Name a favorite ice cream flavor.",
    answers: [
      { id: "a1", label: "Chocolate", points: 33, aliases: ["choco", "fudge", "brownie"] },
      { id: "a2", label: "Vanilla", points: 27, aliases: ["french vanilla", "bean"] },
      { id: "a3", label: "Strawberry", points: 15, aliases: ["berry", "berries", "raspberry"] },
      { id: "a4", label: "Mint Chocolate Chip", points: 10, aliases: ["mint", "mint chip"] },
      {
        id: "a5",
        label: "Cookies & Cream",
        points: 9,
        aliases: ["oreo", "cookies and cream", "cookie dough"],
      },
      {
        id: "a6",
        label: "Pistachio / Caramel",
        points: 6,
        aliases: ["pistachio", "caramel", "salted caramel", "mango", "coffee", "butter pecan"],
      },
    ],
  },
  {
    id: "q_country_visit",
    category: "Travel",
    prompt: "Name a European country tourists dream of visiting.",
    answers: [
      { id: "a1", label: "Italy", points: 31, aliases: ["rome", "venice", "milan", "florence"] },
      { id: "a2", label: "France", points: 26, aliases: ["paris"] },
      { id: "a3", label: "Spain", points: 15, aliases: ["barcelona", "madrid"] },
      { id: "a4", label: "Greece", points: 11, aliases: ["athens", "santorini"] },
      { id: "a5", label: "Switzerland", points: 9, aliases: ["zurich", "alps", "geneva"] },
      {
        id: "a6",
        label: "United Kingdom / Germany",
        points: 8,
        aliases: [
          "uk",
          "england",
          "london",
          "britain",
          "germany",
          "georgia",
          "portugal",
          "netherlands",
        ],
      },
    ],
  },
  {
    id: "q_bad_habit",
    category: "Everyday Life",
    prompt: "Name a common bad habit people try to quit.",
    answers: [
      {
        id: "a1",
        label: "Smoking / Vaping",
        points: 34,
        aliases: ["smoking", "smoke", "cigarettes", "vaping", "vape", "nicotine"],
      },
      {
        id: "a2",
        label: "Biting Nails",
        points: 22,
        aliases: ["nails", "nail biting", "chewing nails"],
      },
      {
        id: "a3",
        label: "Phone Addiction",
        points: 17,
        aliases: ["phone", "scrolling", "social media", "screen time"],
      },
      {
        id: "a4",
        label: "Procrastinating",
        points: 12,
        aliases: ["procrastination", "laziness", "being late", "staying up late"],
      },
      {
        id: "a5",
        label: "Eating Junk Food",
        points: 9,
        aliases: ["junk food", "sugar", "fast food", "overeating", "snacking", "soda", "coffee"],
      },
      {
        id: "a6",
        label: "Swearing / Drinking",
        points: 6,
        aliases: ["swearing", "cursing", "drinking", "alcohol", "spending money", "gambling"],
      },
    ],
  },
];

export const MAIN_SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  ...CORE_MAIN_SURVEY_QUESTIONS,
  ...EXTRA_MAIN_SURVEY_QUESTIONS,
  ...EXTRA_MAIN_SURVEY_QUESTIONS_2,
];

const CORE_FAST_MONEY_QUESTIONS: readonly SurveyQuestion[] = [
  {
    id: "fm_fruit_peel",
    category: "Fast Money",
    prompt: "Name a fruit you peel before eating.",
    answers: [
      { id: "f1", label: "Banana", points: 46, aliases: ["bananas"] },
      {
        id: "f2",
        label: "Orange",
        points: 31,
        aliases: ["oranges", "tangerine", "mandarin", "clementine"],
      },
      { id: "f3", label: "Mango", points: 9, aliases: ["mangoes"] },
      { id: "f4", label: "Kiwi", points: 7, aliases: ["kiwis"] },
      {
        id: "f5",
        label: "Pineapple",
        points: 5,
        aliases: ["apple", "grapefruit", "lemon", "avocado", "pomegranate"],
      },
    ],
  },
  {
    id: "fm_red_thing",
    category: "Fast Money",
    prompt: "Name something naturally red.",
    answers: [
      { id: "f1", label: "Apple", points: 34, aliases: ["apples"] },
      { id: "f2", label: "Rose", points: 24, aliases: ["roses", "flower"] },
      { id: "f3", label: "Tomato", points: 18, aliases: ["tomatoes"] },
      { id: "f4", label: "Blood", points: 13, aliases: ["heart"] },
      {
        id: "f5",
        label: "Strawberry",
        points: 11,
        aliases: ["strawberries", "cherry", "cherries", "fire", "mars", "ladybug", "pepper"],
      },
    ],
  },
  {
    id: "fm_bedtime_hour",
    category: "Fast Money",
    prompt: "Name an hour most adults go to sleep (e.g. 10, 11, 12).",
    answers: [
      { id: "f1", label: "11 PM", points: 37, aliases: ["11", "eleven", "11:00", "11pm"] },
      { id: "f2", label: "10 PM", points: 29, aliases: ["10", "ten", "10:00", "10pm"] },
      {
        id: "f3",
        label: "12 AM (Midnight)",
        points: 21,
        aliases: ["12", "twelve", "midnight", "12am", "12:00", "00"],
      },
      { id: "f4", label: "1 AM", points: 8, aliases: ["1", "one", "1am", "1:00"] },
      { id: "f5", label: "9 PM", points: 5, aliases: ["9", "nine", "9pm", "2", "2am"] },
    ],
  },
  {
    id: "fm_drink_hot",
    category: "Fast Money",
    prompt: "Name a hot beverage.",
    answers: [
      {
        id: "f1",
        label: "Coffee",
        points: 48,
        aliases: ["espresso", "latte", "cappuccino", "americano"],
      },
      {
        id: "f2",
        label: "Tea",
        points: 31,
        aliases: ["green tea", "black tea", "chai", "herbal tea"],
      },
      {
        id: "f3",
        label: "Hot Chocolate",
        points: 16,
        aliases: ["cocoa", "hot cocoa", "chocolate"],
      },
      { id: "f4", label: "Apple Cider", points: 3, aliases: ["cider", "mulled wine", "gluhwein"] },
      { id: "f5", label: "Warm Milk", points: 2, aliases: ["milk", "soup", "broth"] },
    ],
  },
  {
    id: "fm_zoo_big",
    category: "Fast Money",
    prompt: "Name a very large animal.",
    answers: [
      { id: "f1", label: "Elephant", points: 45, aliases: ["elephants"] },
      { id: "f2", label: "Whale", points: 27, aliases: ["blue whale", "whales"] },
      { id: "f3", label: "Giraffe", points: 12, aliases: ["giraffes"] },
      { id: "f4", label: "Hippo", points: 8, aliases: ["hippopotamus", "rhino", "rhinoceros"] },
      {
        id: "f5",
        label: "Bear",
        points: 8,
        aliases: ["polar bear", "grizzly", "dinosaur", "shark", "lion", "gorilla"],
      },
    ],
  },
  {
    id: "fm_winter_wear",
    category: "Fast Money",
    prompt: "Name something you wear in freezing winter weather.",
    answers: [
      {
        id: "f1",
        label: "Coat / Jacket",
        points: 41,
        aliases: ["coat", "jacket", "parka", "puffer"],
      },
      { id: "f2", label: "Gloves / Mittens", points: 21, aliases: ["gloves", "glove", "mittens"] },
      { id: "f3", label: "Scarf", points: 16, aliases: ["scarves"] },
      { id: "f4", label: "Hat / Beanie", points: 13, aliases: ["hat", "beanie", "cap"] },
      {
        id: "f5",
        label: "Boots / Sweater",
        points: 9,
        aliases: ["boots", "sweater", "hoodie", "socks", "wool"],
      },
    ],
  },
  {
    id: "fm_fast_animal",
    category: "Fast Money",
    prompt: "Name an animal known for being fast.",
    answers: [
      { id: "f1", label: "Cheetah", points: 54, aliases: ["cheetahs", "leopard", "panther"] },
      { id: "f2", label: "Horse", points: 16, aliases: ["horses", "mustang"] },
      {
        id: "f3",
        label: "Falcon / Eagle",
        points: 11,
        aliases: ["falcon", "eagle", "hawk", "bird", "ostrich"],
      },
      {
        id: "f4",
        label: "Rabbit / Hare",
        points: 10,
        aliases: ["rabbit", "hare", "bunny", "deer", "gazelle"],
      },
      {
        id: "f5",
        label: "Dog / Greyhound",
        points: 9,
        aliases: ["dog", "greyhound", "tiger", "lion", "shark", "dolphin"],
      },
    ],
  },
  {
    id: "fm_sandwich_fill",
    category: "Fast Money",
    prompt: "Name something you put inside a sandwich.",
    answers: [
      { id: "f1", label: "Cheese", points: 33, aliases: ["cheddar", "swiss", "american cheese"] },
      {
        id: "f2",
        label: "Ham / Turkey",
        points: 28,
        aliases: ["ham", "turkey", "chicken", "salami", "meat", "bacon", "bologna"],
      },
      { id: "f3", label: "Lettuce", points: 17, aliases: ["salad", "greens", "spinach"] },
      {
        id: "f4",
        label: "Tomato",
        points: 12,
        aliases: ["tomatoes", "onion", "pickles", "cucumber"],
      },
      {
        id: "f5",
        label: "Mayo / Mustard",
        points: 10,
        aliases: [
          "mayo",
          "mayonnaise",
          "mustard",
          "ketchup",
          "butter",
          "peanut butter",
          "jelly",
          "egg",
          "tuna",
        ],
      },
    ],
  },
  {
    id: "fm_desk_item",
    category: "Fast Money",
    prompt: "Name something sitting on an office desk.",
    answers: [
      {
        id: "f1",
        label: "Computer / Laptop",
        points: 43,
        aliases: ["computer", "laptop", "pc", "monitor", "screen", "keyboard", "mouse"],
      },
      { id: "f2", label: "Pen / Pencil", points: 24, aliases: ["pen", "pens", "pencil", "marker"] },
      {
        id: "f3",
        label: "Notebook / Paper",
        points: 14,
        aliases: ["paper", "notebook", "notepad", "sticky notes", "post its", "folder"],
      },
      {
        id: "f4",
        label: "Coffee Mug",
        points: 11,
        aliases: ["mug", "coffee", "cup", "water bottle", "water"],
      },
      {
        id: "f5",
        label: "Phone / Stapler",
        points: 8,
        aliases: ["phone", "stapler", "lamp", "calendar", "lamp", "clock"],
      },
    ],
  },
  {
    id: "fm_color_car",
    category: "Fast Money",
    prompt: "Name the most common color for a car.",
    answers: [
      { id: "f1", label: "White", points: 34, aliases: [] },
      { id: "f2", label: "Black", points: 31, aliases: [] },
      { id: "f3", label: "Silver / Gray", points: 20, aliases: ["silver", "gray", "grey"] },
      { id: "f4", label: "Red", points: 8, aliases: [] },
      { id: "f5", label: "Blue", points: 7, aliases: ["navy", "green"] },
    ],
  },
  {
    id: "fm_pocket_item",
    category: "Fast Money",
    prompt: "Name something people carry in their pocket.",
    answers: [
      {
        id: "f1",
        label: "Phone",
        points: 42,
        aliases: ["cell phone", "smartphone", "mobile", "iphone"],
      },
      { id: "f2", label: "Keys", points: 25, aliases: ["key", "car keys"] },
      {
        id: "f3",
        label: "Wallet",
        points: 20,
        aliases: ["money", "cash", "coins", "credit card", "card"],
      },
      {
        id: "f4",
        label: "Lip Balm / Gum",
        points: 7,
        aliases: ["chapstick", "lip balm", "gum", "mints", "tissues"],
      },
      {
        id: "f5",
        label: "Earbuds / Lighter",
        points: 6,
        aliases: ["airpods", "earbuds", "headphones", "lighter", "pen"],
      },
    ],
  },
  {
    id: "fm_sweet_dessert",
    category: "Fast Money",
    prompt: "Name a popular dessert.",
    answers: [
      { id: "f1", label: "Ice Cream", points: 36, aliases: ["icecream", "gelato"] },
      {
        id: "f2",
        label: "Cake",
        points: 30,
        aliases: ["chocolate cake", "cheesecake", "cupcake", "tiramisu"],
      },
      { id: "f3", label: "Cookies", points: 14, aliases: ["cookie", "brownie", "brownies"] },
      { id: "f4", label: "Pie", points: 12, aliases: ["apple pie", "tart", "donut", "donuts"] },
      {
        id: "f5",
        label: "Chocolate / Pudding",
        points: 8,
        aliases: ["chocolate", "pudding", "mousse", "waffle", "crepe"],
      },
    ],
  },
  {
    id: "fm_day_best",
    category: "Fast Money",
    prompt: "Name the best day of the week.",
    answers: [
      { id: "f1", label: "Friday", points: 47, aliases: ["fri"] },
      { id: "f2", label: "Saturday", points: 38, aliases: ["sat"] },
      { id: "f3", label: "Sunday", points: 10, aliases: ["sun"] },
      { id: "f4", label: "Thursday", points: 3, aliases: ["thurs", "thu"] },
      { id: "f5", label: "Wednesday", points: 2, aliases: ["wed", "monday", "tuesday"] },
    ],
  },
  {
    id: "fm_ocean_creature",
    category: "Fast Money",
    prompt: "Name a creature that lives in the ocean.",
    answers: [
      { id: "f1", label: "Shark", points: 35, aliases: ["sharks"] },
      { id: "f2", label: "Whale", points: 24, aliases: ["whales", "orca"] },
      { id: "f3", label: "Dolphin", points: 20, aliases: ["dolphins"] },
      { id: "f4", label: "Fish", points: 12, aliases: ["tuna", "salmon", "clownfish"] },
      {
        id: "f5",
        label: "Octopus / Turtle",
        points: 9,
        aliases: ["octopus", "squid", "jellyfish", "turtle", "crab", "lobster", "starfish"],
      },
    ],
  },
  {
    id: "fm_planet",
    category: "Fast Money",
    prompt: "Name a planet in our solar system (besides Earth).",
    answers: [
      { id: "f1", label: "Mars", points: 44, aliases: [] },
      { id: "f2", label: "Jupiter", points: 22, aliases: [] },
      { id: "f3", label: "Saturn", points: 18, aliases: [] },
      { id: "f4", label: "Venus", points: 10, aliases: [] },
      {
        id: "f5",
        label: "Mercury / Neptune",
        points: 6,
        aliases: ["mercury", "neptune", "uranus", "pluto"],
      },
    ],
  },
];

export const FAST_MONEY_QUESTIONS: readonly SurveyQuestion[] = [
  ...CORE_FAST_MONEY_QUESTIONS,
  ...EXTRA_FAST_MONEY_QUESTIONS,
];

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "my",
  "your",
  "our",
  "their",
  "to",
  "in",
  "on",
  "at",
  "of",
  "for",
  "with",
  "go",
  "get",
  "take",
  "taking",
  "eat",
  "eating",
  "drink",
  "drinking",
  "play",
  "playing",
  "watch",
  "watching",
  "use",
  "using",
  "do",
  "doing",
  "be",
  "being",
  "some",
  "very",
  "big",
  "really",
]);

export function normalizeGuessText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stemToken(tok: string): string {
  if (tok.length > 4 && tok.endsWith("ies")) return `${tok.slice(0, -3)}y`;
  if (tok.length > 4 && tok.endsWith("es")) return tok.slice(0, -2);
  if (tok.length > 3 && tok.endsWith("s") && !tok.endsWith("ss")) return tok.slice(0, -1);
  if (tok.length > 5 && tok.endsWith("ing")) return tok.slice(0, -3);
  return tok;
}

function tokenizeMeaningful(norm: string): string[] {
  const words = norm.split(" ").filter(Boolean);
  const filtered = words.filter((w) => !STOP_WORDS.has(w));
  const use = filtered.length > 0 ? filtered : words;
  return use.map(stemToken);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]!;
  }
  return prev[b.length]!;
}

function phraseMatchesCandidate(guessNorm: string, guessTokens: string[], candRaw: string): number {
  const candNorm = normalizeGuessText(candRaw);
  if (!candNorm) return 0;
  if (guessNorm === candNorm) return 100;

  const candTokens = tokenizeMeaningful(candNorm);
  if (guessTokens.length === 0 || candTokens.length === 0) return 0;

  const guessStem = guessTokens.join(" ");
  const candStem = candTokens.join(" ");
  if (guessStem === candStem) return 96;

  // Multi-word or single-word containment (e.g. "hot black coffee" matches "coffee")
  if (
    candTokens.every((ct) =>
      guessTokens.some(
        (gt) =>
          gt === ct ||
          (gt.length >= 4 && ct.length >= 4 && levenshtein(gt, ct) <= (ct.length >= 7 ? 2 : 1)),
      ),
    )
  ) {
    return 88;
  }

  // Reverse containment when user gives concise core word of a 2-word label (e.g. "brush" -> "Brush Teeth" via alias or token)
  if (
    guessTokens.length === 1 &&
    guessTokens[0]!.length >= 4 &&
    candTokens.some(
      (ct) =>
        ct === guessTokens[0]! ||
        (ct.length >= 4 && levenshtein(guessTokens[0]!, ct) <= (ct.length >= 7 ? 2 : 1)),
    )
  ) {
    return 82;
  }

  // Overall phrase fuzzy match for typos (e.g. "peperoni" -> "pepperoni", "resturant")
  const maxDist = candStem.length >= 7 ? 2 : candStem.length >= 4 ? 1 : 0;
  if (maxDist > 0 && Math.abs(guessStem.length - candStem.length) <= maxDist) {
    if (levenshtein(guessStem, candStem) <= maxDist) {
      return 80;
    }
  }

  return 0;
}

/**
 * Matches a player's typed guess against a survey question's answers using
 * normalization, synonym aliases, plural stemming, and typo-tolerant fuzzy matching.
 */
export function matchSurveyAnswer(
  question: SurveyQuestion,
  rawGuess: string,
): { answer: SurveyAnswer; rankIndex: number } | null {
  const guessNorm = normalizeGuessText(rawGuess);
  if (guessNorm.length === 0) return null;
  const guessTokens = tokenizeMeaningful(guessNorm);

  let bestScore = 0;
  let bestIdx = -1;

  for (let i = 0; i < question.answers.length; i++) {
    const ans = question.answers[i]!;
    const candidates = [ans.label, ...ans.aliases];
    for (const c of candidates) {
      const score = phraseMatchesCandidate(guessNorm, guessTokens, c);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
  }

  if (bestIdx === -1 || bestScore < 75) return null;
  return { answer: question.answers[bestIdx]!, rankIndex: bestIdx };
}

/** Returns true if Fast Money Player 2's guess duplicates Player 1's answer (triggers "UH-UH!" buzzer!). */
export function isFastMoneyDuplicate(
  question: SurveyQuestion,
  pass1Guess: string,
  pass1MatchedId: string | null,
  pass2Guess: string,
): boolean {
  const n1 = normalizeGuessText(pass1Guess);
  const n2 = normalizeGuessText(pass2Guess);
  if (!n1 || !n2) return false;
  if (n1 === n2) return true;

  const t1 = tokenizeMeaningful(n1);
  const t2 = tokenizeMeaningful(n2);
  if (t1.join(" ") === t2.join(" ")) return true;
  if (n1.length >= 4 && n2.length >= 4 && levenshtein(t1.join(" "), t2.join(" ")) <= 1) {
    return true;
  }

  const m2 = matchSurveyAnswer(question, pass2Guess);
  if (pass1MatchedId && m2 && m2.answer.id === pass1MatchedId) {
    return true;
  }
  return false;
}
