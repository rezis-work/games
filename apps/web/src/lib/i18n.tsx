"use client";

import type { GameCategory } from "@casino/game-sdk";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type Locale = "en" | "ka";

interface GameText {
  readonly name: string;
  readonly tagline: string;
}

const GAME_TEXT_KA: Record<string, GameText> = {
  crash: {
    name: "კრაში",
    tagline: "აყევი რაკეტის მულტიპლიკატორს და გაანაღდე აფეთქებამდე",
  },
  slots: {
    name: "ნეონ სლოტი 5×3",
    tagline: "20-ხაზიანი კაზინოს ვიდეო სლოტი Wild-ებით და დიდი მოგებებით",
  },
  "gem-cascade": {
    name: "ძვირფასი ქვების კასკადი",
    tagline: "6×5 კასკადური სლოტი — შეაგროვე 8+ ქვა და გაზარდე კომბო მულტიპლიკატორი",
  },
  "triple-777": {
    name: "სამმაგი 777 რეტრო",
    tagline: "კლასიკური 3×3 ვეგასის სლოტი 2x / 3x / 5x Wild მულტიპლიკატორებით",
  },
  blackjack: {
    name: "ბლექჯეკი",
    tagline: "დაამარცხე დილერი 21-ით — Hit, Stand, Double Down და Split",
  },
  roulette: {
    name: "ევროპული რულეტკა",
    tagline: "ერთნულიანი რულეტკა წითელი/შავი, ათეულების და ზუსტი რიცხვების ფსონებით",
  },
  plinko: {
    name: "პლინკო",
    tagline: "ჩაუშვი ბურთები პირამიდაში და დაიჭირე მაქსიმალური მულტიპლიკატორები",
  },
  mines: {
    name: "ნაღმები",
    tagline: "გახსენი ბრილიანტები და აიცილე ნაღმები — გაანაღდე ნებისმიერ დროს",
  },
  "dragon-tower": {
    name: "დრაკონის კოშკი",
    tagline: "9-სართულიანი ასვლა — აირჩიე უსაფრთხო ფილები და გაზარდე მოგება",
  },
  "coin-flip": {
    name: "მონეტის აგდება",
    tagline: "არიოლი თუ რეშკა — ააწყვე სერია (1.98x → 3.92x…) და გაანაღდე როცა გინდა",
  },
  limbo: {
    name: "ლიმბო",
    tagline: "აირჩიე ნებისმიერი მიზანი 1.01x-დან 1,000,000x-მდე მყისიერი შედეგით",
  },
  slide: {
    name: "პრიზების ლენტი",
    tagline: "მოძრავი ნეონის ბარაბანი იშვიათი 25x და 100x ოქროს ფილებით",
  },
  "scratch-card": {
    name: "ოქროს სკრეჩ ბარათი",
    tagline: "გადაფხიკე 3×3 ბილეთი და დაამთხვიე 3 სიმბოლო 500x-მდე მოგებისთვის",
  },
  dice: {
    name: "კამათელი",
    tagline: "კლასიკური 0–100 კამათელი მორგებადი შანსით და 99% RTP-ით",
  },
  wheel: {
    name: "იღბლის ბორბალი",
    tagline: "დაატრიალე ფერადი სექტორების ბორბალი 50x-მდე მულტიპლიკატორით",
  },
  keno: {
    name: "კენო",
    tagline: "აირჩიე 10 რიცხვამდე 40-დან და მოიგე დამთხვევებზე",
  },
  "video-poker": {
    name: "ვიდეო პოკერი",
    tagline: "Jacks or Better — შეინახე საუკეთესო კარტები და ააწყვე როიალ ფლეში",
  },
  baccarat: {
    name: "ბაკარა",
    tagline: "მოთამაშე / ბანკირი / ფრე ავთენტური მესამე კარტის წესებით",
  },
  hilo: {
    name: "მაღალი თუ დაბალი",
    tagline: "გამოიცანი შემდეგი კარტი მაღალია თუ დაბალი და ააწყვე მოგების სერია",
  },
  "sic-bo": {
    name: "სიკ ბო",
    tagline: "3 კამათლის VIP მაგიდა — დიდი/პატარა, სამეულები და ზუსტი ჯამები",
  },
  "dragon-tiger": {
    name: "დრაკონი და ვეფხვი",
    tagline: "სუპერ სწრაფი 1-კარტიანი VIP დუელი — დრაკონი, ვეფხვი ან ფრე",
  },
  durak: {
    name: "დურაკა PvP",
    tagline: "36-კარტიანი კლასიკური დურაკა მეგობრებთან — პოდკიდნოი და პერევოდნოი",
  },
  backgammon: {
    name: "ნარდი PvP",
    tagline: "1v1 რეალური დროის ნარდი მეგობრებთან — ფსონის შეთანხმება და ELO რეიტინგი",
  },
};

export const DICTIONARY = {
  en: {
    common: {
      brandSub: "ONLINE CASINO",
      lobby: "Lobby",
      durakPvp: "Durak PvP",
      backgammonPvp: "Backgammon PvP",
      walletHistory: "Wallet & History",
      walletShort: "Wallet",
      leaderboard: "Leaderboard",
      newBadge: "NEW",
      pvpBadge: "1v1",
      instantPlay: "Instant Play ($1,000)",
      instantPlayShort: "Play ($1K)",
      signIn: "Sign In",
      signInRegister: "Sign In / Register",
      logout: "Logout",
      faucetClaim: "+$1K",
      faucetCredited: "+$1,000.00 credited!",
      faucetUnavailable: "Faucet unavailable",
      muteTitle: "Mute sound effects",
      unmuteTitle: "Unmute sound effects",
      installApp: "Install App",
      installShort: "Install",
      you: "YOU",
      online: "Online",
      offline: "Offline",
      onlineNow: "Online now",
      refresh: "Refresh",
      decline: "Decline",
      accept: "Accept",
      remove: "Remove",
      later: "Later",
      loading: "Loading...",
      footerText: "Neon Vault Casino • 21 Live Games + 1v1 Durak & Backgammon • Virtual Play-Money",
      backToLobby: "Back to Lobby →",
      playNow: "Play Now →",
    },
    categories: {
      all: "All Games",
      originals: "Originals",
      slots: "Slots",
      table: "Table & Cards",
    },
    lobby: {
      badgeGames: "Exclusive Casino Games",
      badgeInstant: "Instant Play",
      heroTitlePrefix: "Originals, Video Slots & Classic Tables —",
      heroTitleAccent: "All In One Vault",
      heroDesc:
        "Spin 20-line Neon Vault Slots, tumble 6×5 Gem Cascade, challenge friends in 1v1 Durak & Backgammon, or hit Blackjack and Roulette at 60fps.",
      claimCreditsBtn: "Claim +$1,000 Credits",
      startInstantBtn: "Start Instant Play ($1,000 Credits)",
      launchCrash: "Launch Crash",
      playTriple777: "Play Triple 777",
      statOriginalsRtp: "Originals RTP",
      statMaxMult: "Max Multiplier",
      statPayouts: "Payouts",
      statInstant: "Instant",
      statTotalGames: "Total Games",
      statLiveSuffix: "Live",
      durakBadge: "New • 1v1 Card PvP",
      durakStakeBadge: "$50 Default • 0% Rake",
      durakTitle: "Durak PvP Arena (36-Card)",
      durakDesc:
        "Classic 36-card Durak — Podkidnoy (Throw-in) & Perevodnoy (Transfer). Challenge friends, agree on stakes, empty your hand first, and climb ELO!",
      durakCta: "Play Durak PvP",
      bgBadge: "Live 1v1 Board PvP",
      bgStakeBadge: "$50 Default • 0% Rake",
      bgTitle: "Backgammon PvP Arena",
      bgDesc:
        "Add friends, agree on match stakes, play on a live walnut & emerald board, retry for instant rematches, and compete on the ELO leaderboard.",
      bgCta: "Play Backgammon PvP",
      searchPlaceholder: "Search games (e.g. Blackjack, Slots)...",
    },
    auth: {
      welcomeTitle: "Welcome to Neon Vault",
      welcomeSub: "Play-money casino with $1,000 starting credits",
      guestCta: "Play Instantly as Guest ($1,000 Credits)",
      signInTab: "Sign In",
      registerTab: "Create Account",
      usernameOrEmail: "Username or Email",
      username: "Username",
      email: "Email",
      password: "Password",
      pleaseWait: "Please wait...",
      createAccountBonus: "Create Account ($1,000 Bonus)",
    },
    liveFeed: {
      title: "Live Casino Feed",
      liveWs: "Live WS",
      synced: "Synced",
      allBets: "All Bets",
      highRollers: "High Rollers",
      colGame: "Game",
      colPlayer: "Player",
      colWager: "Wager",
      colMultiplier: "Multiplier",
      colPayout: "Payout",
      empty: "No settled bets yet — jump into any game above to light up the live feed!",
    },
    account: {
      title: "Wallet & Bet History",
      guestSubtitle:
        "Sign in or start a Guest account to view your balance, bet history, and transactions.",
      guestBtn: "Instant Guest ($1,000)",
      guestLabel: "Guest Account",
      playerLabel: "Player Account",
      availableBalance: "Available Balance",
      claimBtn: "+$1,000 Credits",
      betHistoryTab: "Bet History",
      transactionsTab: "Transactions",
      loadingRecords: "Loading records...",
      noBets: "No bets placed yet.",
      colGame: "Game",
      colStatus: "Status",
      colWager: "Wager",
      colMultiplier: "Multiplier",
      colPayout: "Payout",
      colTime: "Time",
      colType: "Type",
      colAmount: "Amount",
      colBalanceAfter: "Balance After",
    },
    gameStage: {
      loadingGame: "Loading Game...",
      guestBannerTitle: "Sign in or start a 1-click Guest session to place bets",
      guestBannerSub: "Every player starts with $1,000.00 play-money credits.",
      allGamesCountPrefix: "All",
      allGamesCountSuffix: "Games",
      maxWin: "Max Win",
      recentPlays: "Your Recent Plays",
    },
    toast: {
      durakTitle: "Durak PvP Challenge",
      bgTitle: "Backgammon Challenge",
      challengedYou: "challenged you!",
      proposedStake: "Proposed Stake:",
      acceptJoin: "Accept & Join",
      newFriendReq: "New Friend Request",
      wantsFriends: "wants to be friends",
    },
    chat: {
      title: "Match Chat",
      chatBtn: "Chat",
      chatWith: "Chat with",
      onlineInMatch: "Online in match",
      emptyTitle: "Match Chat Room",
      emptySub: "Text {name} while negotiating stakes or playing live!",
      placeholder: "Message {name}...",
      send: "Send",
      quickChips: ["👋 GL HF!", "🔥 Nice!", "😅 Oops!", "🤝 Rematch?", "🎉 GG!"],
    },
    pvp: {
      tabPlay: "Play & Challenges",
      tabFriends: "Friends",
      tabLeaderboard: "Leaderboard",
      copyFriendTag: "Your Friend Tag (Click to Copy)",
      copiedFriendTag: "✓ Copied Friend Tag!",
      arenaBack: "← Arena",
      potNoRake: "Pot (0% Rake)",
      matchPot: "Match Pot",
      winnerTakesAll: "Winner Takes All",
      eachZeroRake: "each • 0% rake",
      stakePerPlayer: "Stake Per Player",
      proposeAmount: "Propose Amount",
      yourBalance: "Your Balance:",
      leaveFinish: "Leave & Finish Match",
      leaveRoom: "Leave Room",
      agreeReadyPrefix: "Agree on",
      agreeReadySuffix: "& Ready Up",
      readyWaiting: "✓ Ready! Waiting for",
      readyBadge: "✓ READY",
      waitingBadge: "Waiting",
      openTable: "Open Table",
      enterRoom: "Enter Room →",
      acceptEnterRoom: "Accept & Enter Room",
      cancelChallenge: "Cancel Challenge",
      cancelInvite: "Cancel Invite",
      challenge50: "Challenge ($50)",
      addFriendsBtn: "+ Add Friends",
      findAddFriends: "Find & Add Friends",
      findFriendsSub:
        "Search any Neon Vault player by username (friends work across both Durak and Backgammon!).",
      searchUserPlaceholder: "Type at least 2 letters of username...",
      searchingPlayers: "Searching players...",
      alreadyFriends: "✓ Friends",
      requestSent: "Request Sent",
      acceptFriend: "Accept Friend",
      addFriend: "Add Friend",
      incomingFriendReqs: "Incoming Friend Requests",
      sentRequests: "Sent Requests",
      pendingAcceptance: "Pending acceptance...",
      yourFriends: "Your Friends",
      noFriendsYet: "No friends yet — search above!",
      noFriendsCtaPrefix: "You haven't added any friends yet. Head to the",
      noFriendsCtaLink: "Friends tab",
      noFriendsCtaSuffix: "to find players and add them first!",
      activeRooms: "Active Match Rooms",
      recentSeries: "Recent Completed Series",
      retryRematch: "🔄 Retry (Rematch)",
      acceptRetry: "🔄 Accept Retry (Rematch)",
      finishMatch: "🏁 Finish Match",
      finishShort: "🏁 Finish",
      resign: "Resign",
      rank: "Rank",
      player: "Player",
      elo: "ELO",
      record: "W – L",
      recordDraws: "W – L – D",
      winPct: "Win %",
      streak: "Streak",
      netProfit: "Net Profit",
      noRankedGames: "No ranked games completed yet — challenge a friend to claim #1!",
    },
    durak: {
      eyebrow: "1v1 Real-Time 36-Card PvP • 0% House Rake",
      title: "Durak PvP Arena",
      subtitle:
        "Add friends, challenge them to Podkidnoy or Perevodnoy Durak, agree on stakes (default $50), play live, rematch anytime, and climb the ELO leaderboard.",
      roomTitle: "Durak PvP Room",
      signInTitle: "Sign in to play Durak with friends",
      signInSub:
        "Create an account or start Instant Play with $1,000 credits to add friends and challenge them.",
      incomingChallenges: "Incoming Durak Challenges",
      challengeFriendTitle: "Challenge a Friend to Durak",
      challengeFriendSub:
        "Starts at $50.00 default stake — you can negotiate the stake & rules together in the room.",
      waitingAccept: "Waiting for {name} to accept your Durak challenge...",
      challengedYouTitle: "{name} challenged you to 1v1 Durak!",
      stepAgree: "Step 1 • Agree on Stake & Rules",
      setStakeTitle: "Set Your Stake (Default $50.00)",
      setStakeSub:
        "Either player can adjust the wager or rules. Both players must click Ready to deal the 36-card deck.",
      rulesVariant: "Durak Rules Variant",
      podkidnoyTitle: "Podkidnoy (Throw-in)",
      podkidnoyDesc: "Classic Durak — throw in matching ranks to overload the defender.",
      perevodnoyTitle: "Perevodnoy (Transfer)",
      perevodnoyDesc: "Defender can pass an undefended attack back by playing the same rank!",
      activeBadge: "ACTIVE",
      attacker: "ATTACKER",
      defender: "DEFENDER",
      trump: "Trump",
      endBoutBita: "✓ End Bout (Bita)",
      doneThrowingIn: "✓ Done Throwing In (Let Take)",
      takeCards: "📥 Take Cards",
      victory: "VICTORY!",
      draw: "DRAW!",
      durakLost: "DURAK!",
      drawDesc: "Both hands emptied simultaneously — {stake} refunded to each player.",
      winDesc: "You emptied your hand first and won the {pot} pot (+{profit} profit)!",
      lossDesc: "{name} won the {pot} pot. Ready for revenge?",
      tipLabel: "Tip:",
      tipAttack: "Tap any glowing card to attack or throw in matching ranks.",
      tipDefend: "Tap any glowing card to beat an attacking card (higher same suit or Trump).",
      talon: "Talon",
      bita: "Bita",
      rankingsTitle: "Durak Player Rankings (ELO)",
    },
    backgammon: {
      eyebrow: "1v1 Real-Time Multiplayer • 0% House Rake",
      title: "Backgammon PvP Arena",
      subtitle:
        "Add friends, send live challenges, agree on stakes (default $50), play live, rematch instantly, and climb the ELO leaderboard.",
      roomTitle: "Backgammon Room",
      signInTitle: "Sign in to play Backgammon with friends",
      signInSub:
        "Create an account or start Instant Play with $1,000 credits to add friends and challenge them.",
      incomingChallenges: "Incoming Backgammon Challenges",
      challengeFriendTitle: "Challenge a Friend (Default $50 Stake)",
      challengeFriendSub:
        "Pick any friend below to send a live match invite — you can adjust the stake together in the room.",
      waitingFriendAccept: "Waiting for Friend to Accept Challenge",
      bothInRoomAgree: "Both Players In Room • Agree on Stake to Start",
      whiteLabel: "White Checkers (Ivory)",
      blackLabel: "Black Checkers (Obsidian)",
      agreedReady: "✓ AGREED & READY",
      choosingStake: "Choosing Stake...",
      agreedStakeTitle: "Agreed Stake Per Player (Default $50)",
      agreedStakeSub:
        "Winner takes the full {pot} pot (0% house rake). Changing the stake resets Ready status.",
      yourTurnRoll: "⚡ Your Turn — Roll Dice!",
      yourTurnMove: "⚡ Your Turn — Move",
      waitingForTurn: "⏳ Waiting for",
      rollDice: "🎲 Roll Dice",
      tapToRoll: "Tap Roll Dice to start your turn.",
      tapToMove: "Tap any green-highlighted checker, then tap a highlighted point or tray to move.",
      watchingLive: "Watching {name}'s move live...",
      youWon: "You Won!",
      opponentWon: "{name} Won!",
      potCredited: "+{pot} Pot Credited",
      lostStake: "Lost {stake} Stake",
      wantsRematch: "{name} wants a rematch! Click Retry to play again.",
      challengeDeclined: "Challenge Declined",
      seriesFinished: "Match Series Finished",
      backToArena: "Back to Backgammon Arena",
      rankingsTitle: "Backgammon Player Rankings (ELO)",
      pips: "Pips",
    },
    pwa: {
      badge: "Install App",
      title: "Install Neon Vault App",
      subtitle: "Play Durak, Backgammon & 21 games full-screen right from your home screen.",
      installNow: "Install Now",
      gotIt: "Got It",
      notNow: "Not Now",
      iosStep1: "Tap the Share button",
      iosStep1Suffix: "at the bottom of Safari",
      iosStep2: 'Scroll down and tap "Add to Home Screen"',
      iosOtherStep1: "Tap the Share button",
      iosOtherStep1Suffix: "in your browser bar (or open in Safari)",
      iosOtherStep2: 'Select "Add to Home Screen" to install full-screen',
      macSafariStep1: 'Click "File" → "Add to Dock" in Safari menu bar',
      macSafariStep2: "Or click the Share icon in the toolbar → Add to Dock",
      genericStep1: "Open your browser menu (⋮ or address bar install icon)",
      genericStep2: 'Choose "Install Neon Vault" or "Add to Home Screen"',
    },
  },
  ka: {
    common: {
      brandSub: "ონლაინ კაზინო",
      lobby: "ლობი",
      durakPvp: "დურაკა PvP",
      backgammonPvp: "ნარდი PvP",
      walletHistory: "საფულე და ისტორია",
      walletShort: "საფულე",
      leaderboard: "ლიდერბორდი",
      newBadge: "ახალი",
      pvpBadge: "1v1",
      instantPlay: "სწრაფი თამაში ($1,000)",
      instantPlayShort: "თამაში ($1K)",
      signIn: "შესვლა",
      signInRegister: "შესვლა / რეგისტრაცია",
      logout: "გასვლა",
      faucetClaim: "+$1K",
      faucetCredited: "+$1,000.00 დაგერიცხა!",
      faucetUnavailable: "კრედიტი დროებით მიუწვდომელია",
      muteTitle: "ხმის გათიშვა",
      unmuteTitle: "ხმის ჩართვა",
      installApp: "აპის დაყენება",
      installShort: "დაყენება",
      you: "შენ",
      online: "ონლაინ",
      offline: "ოფლაინ",
      onlineNow: "ახლა ონლაინაა",
      refresh: "განახლება",
      decline: "უარყოფა",
      accept: "მიღება",
      remove: "წაშლა",
      later: "მოგვიანებით",
      loading: "იტვირთება...",
      footerText: "Neon Vault კაზინო • 21 თამაში + 1v1 დურაკა და ნარდი • ვირტუალური კრედიტები",
      backToLobby: "ლობიში დაბრუნება →",
      playNow: "თამაში →",
    },
    categories: {
      all: "ყველა თამაში",
      originals: "ორიგინალები",
      slots: "სლოტები",
      table: "მაგიდა და ბანქო",
    },
    lobby: {
      badgeGames: "ექსკლუზიური თამაში",
      badgeInstant: "მყისიერი თამაში",
      heroTitlePrefix: "ორიგინალები, სლოტები და მაგიდის თამაშები —",
      heroTitleAccent: "ერთ სეიფში",
      heroDesc:
        "დაატრიალე 20-ხაზიანი ნეონ სლოტი, ითამაშე 6×5 ქვების კასკადი, გამოიწვიე მეგობრები 1v1 დურაკასა და ნარდში, ან ითამაშე ბლექჯეკი და რულეტკა 60fps-ზე.",
      claimCreditsBtn: "მიიღე +$1,000 კრედიტი",
      startInstantBtn: "დაიწყე სწრაფი თამაში ($1,000)",
      launchCrash: "კრაშის დაწყება",
      playTriple777: "სამმაგი 777",
      statOriginalsRtp: "ორიგინალების RTP",
      statMaxMult: "მაქს. კოეფიციენტი",
      statPayouts: "გადახდა",
      statInstant: "მყისიერი",
      statTotalGames: "სულ თამაში",
      statLiveSuffix: "აქტიური",
      durakBadge: "ახალი • 1v1 ბანქო PvP",
      durakStakeBadge: "სტანდარტ. $50 • 0% საკომისიო",
      durakTitle: "დურაკა PvP არენა (36 კარტი)",
      durakDesc:
        "კლასიკური 36-კარტიანი დურაკა — პოდკიდნოი და პერევოდნოი. გამოიწვიე მეგობრები, შეათანხმე ფსონი, დაცალე ხელი პირველმა და ადი ELO რეიტინგში!",
      durakCta: "დურაკას თამაში",
      bgBadge: "ლაივ 1v1 სამაგიდო PvP",
      bgStakeBadge: "სტანდარტ. $50 • 0% საკომისიო",
      bgTitle: "ნარდი PvP არენა",
      bgDesc:
        "დაამატე მეგობრები, შეათანხმე ფსონი, ითამაშე კაკლისა და ზურმუხტის დაფაზე, ითამაშე რევანში მყისიერად და ადი ELO ლიდერბორდში.",
      bgCta: "ნარდის თამაში",
      searchPlaceholder: "მოძებნე თამაში (მაგ. ბლექჯეკი, სლოტი)...",
    },
    auth: {
      welcomeTitle: "კეთილი იყოს შენი მობრძანება",
      welcomeSub: "ვირტუალური კაზინო $1,000 საწყისი კრედიტით",
      guestCta: "სწრაფი შესვლა სტუმრად ($1,000)",
      signInTab: "შესვლა",
      registerTab: "რეგისტრაცია",
      usernameOrEmail: "მომხმარებელი ან ელფოსტა",
      username: "მომხმარებლის სახელი",
      email: "ელფოსტა",
      password: "პაროლი",
      pleaseWait: "გთხოვთ დაელოდოთ...",
      createAccountBonus: "ანგარიშის შექმნა ($1,000 ბონუსი)",
    },
    liveFeed: {
      title: "ლაივ ფსონების ლენტი",
      liveWs: "ლაივ WS",
      synced: "სინქრონული",
      allBets: "ყველა ფსონი",
      highRollers: "დიდი ფსონები",
      colGame: "თამაში",
      colPlayer: "მოთამაშე",
      colWager: "ფსონი",
      colMultiplier: "კოეფიციენტი",
      colPayout: "მოგება",
      empty: "ჯერ დასრულებული ფსონები არ არის — აირჩიე ნებისმიერი თამაში ზემოთ!",
    },
    account: {
      title: "საფულე და ფსონების ისტორია",
      guestSubtitle:
        "შედი ანგარიშში ან გახსენი სტუმრის სესია ბალანსის, ისტორიისა და ტრანზაქციების სანახავად.",
      guestBtn: "სწრაფი სტუმარი ($1,000)",
      guestLabel: "სტუმრის ანგარიში",
      playerLabel: "მოთამაშის ანგარიში",
      availableBalance: "ხელმისაწვდომი ბალანსი",
      claimBtn: "+$1,000 კრედიტი",
      betHistoryTab: "ფსონების ისტორია",
      transactionsTab: "ტრანზაქციები",
      loadingRecords: "ჩანაწერები იტვირთება...",
      noBets: "ჯერ ფსონი არ განთავსებულა.",
      colGame: "თამაში",
      colStatus: "სტატუსი",
      colWager: "ფსონი",
      colMultiplier: "კოეფიციენტი",
      colPayout: "მოგება",
      colTime: "დრო",
      colType: "ტიპი",
      colAmount: "თანხა",
      colBalanceAfter: "ბალანსი შემდეგ",
    },
    gameStage: {
      loadingGame: "თამაში იტვირთება...",
      guestBannerTitle: "შედი ან დაიწყე სტუმრის სესია ფსონების დასადებად",
      guestBannerSub: "ყველა მოთამაშე იწყებს $1,000.00 ვირტუალური კრედიტით.",
      allGamesCountPrefix: "ყველა",
      allGamesCountSuffix: "თამაში",
      maxWin: "მაქს. მოგება",
      recentPlays: "შენი ბოლო თამაშები",
    },
    toast: {
      durakTitle: "დურაკას გამოწვევა",
      bgTitle: "ნარდის გამოწვევა",
      challengedYou: "გიწვევს სათამაშოდ!",
      proposedStake: "შემოთავაზებული ფსონი:",
      acceptJoin: "მიღება და შესვლა",
      newFriendReq: "მეგობრობის მოთხოვნა",
      wantsFriends: "გთავაზობს დამეგობრებას",
    },
    chat: {
      title: "მატჩის ჩატი",
      chatBtn: "ჩატი",
      chatWith: "ჩატი —",
      onlineInMatch: "მატჩში ონლაინაა",
      emptyTitle: "მატჩის ჩატის ოთახი",
      emptySub: "მიწერე {name}-ს ფსონის შეთანხმებისას ან თამაშის დროს!",
      placeholder: "მიწერე {name}-ს...",
      send: "გაგზავნა",
      quickChips: ["👋 წარმატებები!", "🔥 მაგარია!", "😅 უი!", "🤝 რევანში?", "🎉 კარგი თამაში!"],
    },
    pvp: {
      tabPlay: "თამაში და გამოწვევები",
      tabFriends: "მეგობრები",
      tabLeaderboard: "ლიდერბორდი",
      copyFriendTag: "შენი მეგობრის ტეგი (დააკოპირე)",
      copiedFriendTag: "✓ ტეგი დაკოპირდა!",
      arenaBack: "← არენა",
      potNoRake: "ბანკი (0% საკ.)",
      matchPot: "მატჩის ბანკი",
      winnerTakesAll: "გამარჯვებული იღებს სრულად",
      eachZeroRake: "თითო • 0% საკომისიო",
      stakePerPlayer: "ფსონი თითო მოთამაშეზე",
      proposeAmount: "თანხის შეთავაზება",
      yourBalance: "შენი ბალანსი:",
      leaveFinish: "გასვლა და დასრულება",
      leaveRoom: "ოთახის დატოვება",
      agreeReadyPrefix: "ვეთანხმები",
      agreeReadySuffix: "და მზად ვარ",
      readyWaiting: "✓ მზად ხარ! ველოდებით",
      readyBadge: "✓ მზადაა",
      waitingBadge: "მოლოდინში",
      openTable: "მაგიდის გახსნა",
      enterRoom: "შესვლა →",
      acceptEnterRoom: "მიღება და შესვლა",
      cancelChallenge: "გამოწვევის გაუქმება",
      cancelInvite: "მოწვევის გაუქმება",
      challenge50: "გამოწვევა ($50)",
      addFriendsBtn: "+ მეგობრის დამატება",
      findAddFriends: "მოძებნე და დაამატე მეგობრები",
      findFriendsSub:
        "მოძებნე ნებისმიერი მოთამაშე სახელით (მეგობრები საერთოა დურაკასა და ნარდისთვის!).",
      searchUserPlaceholder: "ჩაწერე მინიმუმ 2 ასო...",
      searchingPlayers: "მოთამაშეების ძიება...",
      alreadyFriends: "✓ მეგობრები",
      requestSent: "მოთხოვნა გაგზავნილია",
      acceptFriend: "დამეგობრება",
      addFriend: "დამატება",
      incomingFriendReqs: "შემოსული მეგობრობის მოთხოვნები",
      sentRequests: "გაგზავნილი მოთხოვნები",
      pendingAcceptance: "ელოდება დადასტურებას...",
      yourFriends: "შენი მეგობრები",
      noFriendsYet: "ჯერ მეგობრები არ გყავს — მოძებნე ზემოთ!",
      noFriendsCtaPrefix: "ჯერ მეგობრები არ დაგიმატებია. გადადი",
      noFriendsCtaLink: "მეგობრების ჩანართში",
      noFriendsCtaSuffix: "და დაამატე მოთამაშეები!",
      activeRooms: "აქტიური მატჩის ოთახები",
      recentSeries: "ბოლო დასრულებული სერიები",
      retryRematch: "🔄 თავიდან (რევანში)",
      acceptRetry: "🔄 რევანშის მიღება",
      finishMatch: "🏁 დასრულება",
      finishShort: "🏁 დასრულება",
      resign: "დანებება",
      rank: "ადგილი",
      player: "მოთამაშე",
      elo: "ELO",
      record: "მოგ – წაგ",
      recordDraws: "მოგ – წაგ – ფრე",
      winPct: "მოგება %",
      streak: "სერია",
      netProfit: "წმინდა მოგება",
      noRankedGames: "ჯერ რეიტინგული მატჩი არ დასრულებულა — გამოიწვიე მეგობარი და დაიკავე #1!",
    },
    durak: {
      eyebrow: "1v1 რეალური დროის 36-კარტიანი PvP • 0% საკომისიო",
      title: "დურაკა PvP არენა",
      subtitle:
        "დაამატე მეგობრები, გამოიწვიე პოდკიდნოი ან პერევოდნოი დურაკაში, შეათანხმე ფსონი (სტანდარტულად $50), ითამაშე ლაივში და ადი ELO ლიდერბორდში.",
      roomTitle: "დურაკას მატჩის ოთახი",
      signInTitle: "შედი მეგობრებთან დურაკას სათამაშოდ",
      signInSub:
        "შექმენი ანგარიში ან დაიწყე სწრაფი თამაში $1,000 კრედიტით მეგობრების დასამატებლად.",
      incomingChallenges: "შემოსული დურაკას გამოწვევები",
      challengeFriendTitle: "გამოიწვიე მეგობარი დურაკაში",
      challengeFriendSub:
        "იწყება $50.00 სტანდარტული ფსონით — ოთახში ორივე მოთამაშეს შეუძლია თანხის და წესების შეცვლა.",
      waitingAccept: "ველოდებით {name}-ის თანხმობას დურაკას გამოწვევაზე...",
      challengedYouTitle: "{name} გიწვევს 1v1 დურაკაში!",
      stepAgree: "ნაბიჯი 1 • შეათანხმეთ ფსონი და წესები",
      setStakeTitle: "აირჩიეთ ფსონი (სტანდარტ. $50.00)",
      setStakeSub:
        "ორივე მოთამაშეს შეუძლია ფსონის ან ვარიანტის შეცვლა. დასარიგებლად ორივემ დააჭირეთ მზადყოფნას.",
      rulesVariant: "დურაკას ვარიანტი",
      podkidnoyTitle: "პოდკიდნოი (ჩაგდებით)",
      podkidnoyDesc: "კლასიკური დურაკა — ჩაუგდე მაგიდაზე არსებული რანგის კარტები დამცველს.",
      perevodnoyTitle: "პერევოდნოი (გადატანით)",
      perevodnoyDesc: "დამცველს შეუძლია შეტევის გადატანა იგივე რანგის კარტის დადებით!",
      activeBadge: "აქტიური",
      attacker: "თავდამსხმელი",
      defender: "დამცველი",
      trump: "კოზირი",
      endBoutBita: "✓ ბიტა (დასრულება)",
      doneThrowingIn: "✓ ჩაგდება დავასრულე",
      takeCards: "📥 ბანქოს აღება",
      victory: "გამარჯვება!",
      draw: "ფრე!",
      durakLost: "დურაკა!",
      drawDesc: "ორივე ხელი ერთდროულად დაიცალა — {stake} დაუბრუნდა ორივე მოთამაშეს.",
      winDesc: "ხელი პირველმა დაცალე და მოიგე {pot} ბანკი (+{profit} მოგება)!",
      lossDesc: "{name}-მა მოიგო {pot} ბანკი. მზად ხარ რევანშისთვის?",
      tipLabel: "მინიშნება:",
      tipAttack: "დააჭირე მწვანედ განათებულ კარტს შესატევად ან ჩასაგდებად.",
      tipDefend: "დააჭირე განათებულ კარტს შეტევის გასაჭრელად (უფრო მაღალი მასტი ან კოზირი).",
      talon: "დასტა",
      bita: "ბიტა",
      rankingsTitle: "დურაკას მოთამაშეების რეიტინგი (ELO)",
    },
    backgammon: {
      eyebrow: "1v1 რეალური დროის მულტიფლეიერი • 0% საკომისიო",
      title: "ნარდი PvP არენა",
      subtitle:
        "დაამატე მეგობრები, გაგზავნე გამოწვევა, შეათანხმე ფსონი (სტანდარტულად $50), ითამაშე ლაივში, მოითხოვე რევანში და ადი ELO ლიდერბორდში.",
      roomTitle: "ნარდის ოთახი",
      signInTitle: "შედი მეგობრებთან ნარდის სათამაშოდ",
      signInSub:
        "შექმენი ანგარიში ან დაიწყე სწრაფი თამაში $1,000 კრედიტით მეგობრების დასამატებლად.",
      incomingChallenges: "შემოსული ნარდის გამოწვევები",
      challengeFriendTitle: "გამოიწვიე მეგობარი (სტანდარტ. $50)",
      challengeFriendSub:
        "აირჩიე მეგობარი ლაივ მოწვევის გასაგზავნად — ფსონს ოთახში ერთად შეათანხმებთ.",
      waitingFriendAccept: "ველოდებით მეგობრის თანხმობას გამოწვევაზე",
      bothInRoomAgree: "ორივე ოთახშია • შეათანხმეთ ფსონი დასაწყებად",
      whiteLabel: "თეთრი ქვები",
      blackLabel: "შავი ქვები",
      agreedReady: "✓ მზადაა",
      choosingStake: "ფსონს არჩევს...",
      agreedStakeTitle: "შეთანხმებული ფსონი თითოზე (სტანდარტ. $50)",
      agreedStakeSub:
        "გამარჯვებული იღებს სრულ {pot} ბანკს (0% საკომისიო). თანხის შეცვლა მზადყოფნას ანულებს.",
      yourTurnRoll: "⚡ შენი სვლაა — გააგორე კამათელი!",
      yourTurnMove: "⚡ შენი სვლაა — გადაადგილე",
      waitingForTurn: "⏳ ველოდებით",
      rollDice: "🎲 კამათლის გაგორება",
      tapToRoll: "დააჭირე კამათლის გაგორებას სვლის დასაწყებად.",
      tapToMove: "დააჭირე მწვანედ განათებულ ქვას, შემდეგ კი მონიშნულ უჯრას.",
      watchingLive: "ვადევნებთ თვალს {name}-ის სვლას...",
      youWon: "გაიმარჯვე!",
      opponentWon: "{name}-მა გაიმარჯვა!",
      potCredited: "+{pot} ბანკი დაგერიცხა",
      lostStake: "წააგე {stake} ფსონი",
      wantsRematch: "{name}-ს რევანში უნდა! დააჭირე თავიდან სათამაშოდ.",
      challengeDeclined: "გამოწვევა უარყოფილია",
      seriesFinished: "მატჩის სერია დასრულდა",
      backToArena: "ნარდის არენაში დაბრუნება",
      rankingsTitle: "ნარდის მოთამაშეების რეიტინგი (ELO)",
      pips: "პიპსი",
    },
    pwa: {
      badge: "აპის დაყენება",
      title: "დააყენე Neon Vault აპლიკაცია",
      subtitle:
        "ითამაშე დურაკა, ნარდი და 21 კაზინოს თამაში სრულ ეკრანზე პირდაპირ მთავარი ეკრანიდან.",
      installNow: "დაყენება",
      gotIt: "გასაგებია",
      notNow: "არა ახლა",
      iosStep1: "დააჭირე გაზიარების ღილაკს",
      iosStep1Suffix: "Safari-ს ქვედა პანელზე",
      iosStep2: 'ჩამოსქროლე და აირჩიე "Add to Home Screen" (მთავარ ეკრანზე დამატება)',
      iosOtherStep1: "დააჭირე გაზიარების ღილაკს",
      iosOtherStep1Suffix: "ბრაუზერში (ან გახსენი Safari-ში)",
      iosOtherStep2: 'აირჩიე "Add to Home Screen" სრულეკრანიანი აპის დასაყენებლად',
      macSafariStep1: 'დააჭირე მენიუში "File" → "Add to Dock"',
      macSafariStep2: "ან დააჭირე გაზიარების ხატულას → Add to Dock",
      genericStep1: "გახსენი ბრაუზერის მენიუ (⋮ ან მისამართის ველში დაყენების ხატულა)",
      genericStep2: 'აირჩიე "Install Neon Vault" ან "მთავარ ეკრანზე დამატება"',
    },
  },
} as const;

export type Translations = (typeof DICTIONARY)["en"] | (typeof DICTIONARY)["ka"];

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: Translations;
  gameInfo: (slug: string, fallbackName: string, fallbackTagline?: string) => GameText;
  categoryLabel: (category: GameCategory | "all") => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_KEY = "nv_locale";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "ka" || saved === "en") {
        setLocaleState(saved);
        document.documentElement.lang = saved;
        return;
      }
      if (navigator.language?.toLowerCase().startsWith("ka")) {
        setLocaleState("ka");
        document.documentElement.lang = "ka";
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === "en" ? "ka" : "en");
  }, [locale, setLocale]);

  const gameInfo = useCallback(
    (slug: string, fallbackName: string, fallbackTagline = ""): GameText => {
      if (locale === "ka" && GAME_TEXT_KA[slug]) {
        return GAME_TEXT_KA[slug]!;
      }
      return { name: fallbackName, tagline: fallbackTagline };
    },
    [locale],
  );

  const categoryLabel = useCallback(
    (category: GameCategory | "all"): string => {
      const cats = DICTIONARY[locale].categories;
      if (category === "originals") return cats.originals;
      if (category === "slots") return cats.slots;
      if (category === "table") return cats.table;
      return cats.all;
    },
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: DICTIONARY[locale],
      gameInfo,
      categoryLabel,
    }),
    [locale, setLocale, toggleLocale, gameInfo, categoryLabel],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

export function formatTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

const SOLO_GAME_UI_KA: Record<string, string> = {
  "Bet Amount ($)": "ფსონის თანხა ($)",
  "Bet Per Ball ($)": "ფსონი ბურთზე ($)",
  "Hand Bet ($)": "ფსონი ხელზე ($)",
  "Spin Bet ($)": "სპინის ფსონი ($)",
  "Ticket Price ($)": "ბილეთის ფასი ($)",
  "Total Bet": "ჯამური ფსონი",
  "Total Bet (20 Lines) ($)": "ჯამური ფსონი (20 ხაზი) ($)",
  "Total Bet (All 5 Lines) ($)": "ჯამური ფსონი (5 ხაზი) ($)",
  "Win Chance:": "მოგების შანსი:",
  "Target Payout": "სამიზნე მოგება",
  "Target Win Payout": "სამიზნე მოგება",
  "Est. Win Payout": "სავარაუდო მოგება",
  "Auto Cashout Multiplier (x)": "ავტო განაღდება (x)",
  "Target Multiplier (1.01x – 1,000,000x)": "სამიზნე კოეფიციენტი (1.01x – 1,000,000x)",
  "Roll Dice": "კამათლის გაგორება",
  "Rolling...": "გორდება...",
  "Roll Over ⇄": "ზემოთ გაგორება ⇄",
  "Roll Under ⇄": "ქვემოთ გაგორება ⇄",
  "Launch Rocket": "რაკეტის გაშვება",
  "Launching...": "ეშვება...",
  "Rocket Flying...": "რაკეტა მიფრინავს...",
  "Cash Out": "განაღდება",
  "Play Limbo": "ლიმბოს თამაში",
  "Spin Reels": "ბარაბნის დატრიალება",
  "Spinning Reels...": "ბარაბანი ტრიალებს...",
  "Spin Triple 777": "სამმაგი 777 დატრიალება",
  "Spin Wheel": "ბორბლის დატრიალება",
  "Wheel Spinning...": "ბორბალი ტრიალებს...",
  "Spinning...": "ტრიალებს...",
  "Spin Case Ribbon": "ლენტის დატრიალება",
  "Sliding Ribbon...": "ლენტი მოძრაობს...",
  "Drop Gems": "ქვების ჩამოყრა",
  "Cascading...": "კასკადი...",
  "Drop 5× Burst": "5× ბურთის ჩაშვება",
  "Buy Gold Ticket": "ოქროს ბილეთის ყიდვა",
  "Printing Ticket...": "ბილეთი იბეჭდება...",
  "Scratch All Foil": "მთლიანად გადაფხეკა",
  "Revealing...": "იხსნება...",
  "Start Mines Round": "ნაღმების დაწყება",
  "Pick a Tile on Grid": "აირჩიე უჯრა ბადეზე",
  "Start Climb": "ასვლის დაწყება",
  "Pick a Tile on Floor 1": "აირჩიე ფილა 1-ლ სართულზე",
  "Deal Blackjack Hand": "დარიგება",
  "Deal 5 Cards": "5 კარტის დარიგება",
  "Deal Cards": "კარტის დარიგება",
  "Deal Showdown": "დუელის დაწყება",
  "Deal Starting Card": "საწყისი კარტის დარიგება",
  "Dealing...": "რიგდება...",
  "Draw Replacements": "კარტების გამოცვლა",
  "Draw 10 Numbers": "10 რიცხვის გათამაშება",
  "Drawing...": "თამაშდება...",
  "Pick Numbers First": "ჯერ აირჩიე რიცხვები",
  "Shake 3 Dice": "3 კამათლის გაგორება",
  "Shaking Dome...": "კამათლები გორდება...",
  Hit: "კარტი",
  Stand: "საკმარისია",
  Double: "გაორმაგება",
  Split: "გაყოფა",
  Higher: "მაღალი",
  Lower: "დაბალი",
  "⏭ Skip Card": "⏭ გამოტოვება",
  Player: "მოთამაშე",
  Banker: "ბანკირი",
  Tie: "ფრე",
  "Suited Tie": "ერთმასტიანი ფრე",
  "Big (11–17)": "დიდი (11–17)",
  "Small (4–10)": "პატარა (4–10)",
  "Any Triple": "ნებისმიერი სამეული",
  "Specific Doubles (11x)": "კონკრეტული დუბლი (11x)",
  "Specific Triples (181x)": "კონკრეტული სამეული (181x)",
  "Exact Sum Totals": "ზუსტი ჯამები",
  Difficulty: "სირთულე",
  "Risk & Rows": "რისკი და რიგები",
  "Risk & Segments": "რისკი და სექტორები",
  "Risk & Board Tools": "რისკი და ხელსაწყოები",
  "Case Tier Volatility": "რისკის დონე",
  "Select Chip Value": "აირჩიე ფიშკის ღირებულება",
  Chip: "ფიშკა",
  "Auto Pick": "ავტო არჩევა",
  Clear: "გასუფთავება",
  "Clear Board": "დაფის გასუფთავება",
  Undo: "დაბრუნება",
  Rebet: "გამეორება",
  "Quick Hold Toggles": "სწრაფი შენახვა",
  "How to Play": "თამაშის წესები",
  "Streak Rules": "სერიის წესები",
  "Last Spin": "ბოლო სპინი",
  "Selected:": "არჩეულია:",
  "Max Edge:": "მაქს. კიდე:",
  "Top Wedge:": "ზედა სექტორი:",
  "Win 1 to unlock": "მოიგე 1 გასახსნელად",
  "Win a Flip to Cash Out": "მოიგე აგდება გასანაღდებლად",
  Classic: "კლასიკური",
  Standard: "სტანდარტული",
  "High Vault": "მაღალი სეიფი",
  "Multiplier Wilds": "Wild მულტიპლიკატორები",
  "Grand Vault Prize (500x)": "მთავარი პრიზი (500x)",
  "Max Spin Win (2,500x)": "მაქს. მოგება (2,500x)",
  "Triple 5× Wild Jackpot": "სამმაგი 5× Wild ჯეკპოტი",
  "Scatter-Pays Tumble Mechanics": "კასკადური Scatter მექანიკა",
  "No 8+ cluster match — spin again!": "8+ დამთხვევა არ იყო — სცადე თავიდან!",
  "No payline match — pull the lever again!": "ხაზი არ დაემთხვა — სცადე თავიდან!",
};

export function translateSoloUiText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  const translated = SOLO_GAME_UI_KA[trimmed];
  if (translated) {
    return raw.replace(trimmed, translated);
  }
  return raw;
}
