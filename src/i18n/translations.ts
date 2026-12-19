export type Lang = 'ru' | 'en';

export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface Translations {
  appTitle: string;
  appSubtitle: string;
  menu: {
    playCoach: string;
    playCoachSub: string;
    playFriend: string;
    playFriendSub: string;
    settings: string;
    settingsSub: string;
    hintDesktop: string;
    hintMobile: string;
  };
  coaches: {
    title: string;
    back: string;
    startGame: string;
    sideLabel: string;
    sideWhite: string;
    sideRandom: string;
    sideBlack: string;
    timeLabel: string;
    noClock: string;
    tierLow: string;
    tierUci: string;
    tierMax: string;
    galaxyBadge: string;
    eloSuffix: string;
  };
  multiplayer: {
    title: string;
    createTab: string;
    joinTab: string;
    createRoom: string;
    creating: string;
    roomCode: string;
    copyCode: string;
    copyLink: string;
    copied: string;
    waitingOpponent: string;
    waitingSub: string;
    shareHint: string;
    joinPlaceholder: string;
    joinButton: string;
    connecting: string;
    connected: string;
    reconnecting: string;
    opponentLeft: string;
    opponentReady: string;
    errorInvalidCode: string;
    errorPeerFailed: string;
    errorRoomUnavailable: string;
    yourColor: string;
    randomColor: string;
    hostLabel: string;
    guestLabel: string;
    leaveRoom: string;
    rematchWaiting: string;
  };
  game: {
    yourTurn: string;
    opponentTurn: string;
    thinking: string;
    handMoving: string;
    evaluating: string;
    check: string;
    white: string;
    black: string;
    you: string;
    friend: string;
    flipBoard: string;
    offerDraw: string;
    resign: string;
    newGame: string;
    menu: string;
    evalBar: string;
    movesTab: string;
    chatTab: string;
    noMovesYet: string;
    copyPgn: string;
    downloadPgn: string;
    pgnCopied: string;
    pgnDownloaded: string;
    chatPlaceholder: string;
    chatSend: string;
    chatEmpty: string;
    chatSystemConnected: string;
    chatSystemDisconnected: string;
    chatSystemReconnected: string;
    drawOfferSent: string;
    drawOfferReceived: string;
    drawDeclined: string;
    accept: string;
    decline: string;
    rematchOfferReceived: string;
    confirmResign: string;
    confirmNewGame: string;
    reviewModeBadge: string;
    exitReview: string;
    firstMove: string;
    prevMove: string;
    nextMove: string;
    lastMove: string;
    accuracy: string;
    opening: string;
    loadingScene: string;
    loadingEngine: string;
    loadingHand: string;
    sceneReady: string;
    dragIllegalHint: string;
    promoteTitle: string;
    pieceQueen: string;
    pieceRook: string;
    pieceBishop: string;
    pieceKnight: string;
    themeLight: string;
    themeDark: string;
    fpsLabel: string;
  };
  settings: {
    title: string;
    theme: string;
    themeLight: string;
    themeDark: string;
    themeSystem: string;
    language: string;
    volume: string;
    mute: string;
    unmute: string;
    showEvalBar: string;
    showLiveEval: string;
    showBloom: string;
    close: string;
    resetHint: string;
  };
  gameOver: {
    victory: string;
    defeat: string;
    draw: string;
    whiteWins: string;
    blackWins: string;
    reasonCheckmate: string;
    reasonStalemate: string;
    reasonFiftyMove: string;
    reasonThreefold: string;
    reasonInsufficient: string;
    reasonResign: string;
    reasonDrawAgreement: string;
    reasonTimeout: string;
    accuracyTitle: string;
    evalChartTitle: string;
    evalChartHint: string;
    breakdownTitle: string;
    reviewBoard: string;
    rematch: string;
    chooseCoach: string;
    mainMenu: string;
    exportPgn: string;
    analyzingGame: string;
  };
  moveClasses: Record<MoveClass, { label: string; symbol: string; desc: string }>;
  moveEval: {
    bestWas: string;
    epLoss: string;
    mateIn: string;
    forgedSacrifice: string;
    onlyGoodMove: string;
    missedChance: string;
    trickyTrap: string;
    theoryMove: string;
    engineTop: string;
    closeToBest: string;
    solidChoice: string;
    slightSlip: string;
    clearMistake: string;
    heavyBlunder: string;
  };
}

export const TRANSLATIONS: Record<Lang, Translations> = {
  ru: {
    appTitle: 'Nebula Gambit',
    appSubtitle: 'Реалистичные 3D-шахматы с живой рукой, Stockfish 19 и разбором каждого хода',
    menu: {
      playCoach: 'Играть с тренером',
      playCoachSub: '8 уровней: от 400 Elo до Astra (3200)',
      playFriend: 'Играть с другом',
      playFriendSub: '1×1 онлайн по коду или ссылке (P2P WebRTC)',
      settings: 'Настройки',
      settingsSub: 'Тема, звук, язык, качество графики',
      hintDesktop: 'ЛКМ — перетаскивание фигуры • ПКМ — вращение камеры • Колесо — зум',
      hintMobile: 'Тап / перетаскивание — ход • Жест по фону — камера • Щипок — зум',
    },
    coaches: {
      title: 'Выбор тренера',
      back: 'В меню',
      startGame: 'Начать партию',
      sideLabel: 'Ваш цвет',
      sideWhite: 'Белые',
      sideRandom: 'Случайно',
      sideBlack: 'Чёрные',
      timeLabel: 'Контроль времени',
      noClock: 'Без часов',
      tierLow: 'Любитель (Skill Level)',
      tierUci: 'Рейтинг (UCI_Elo)',
      tierMax: 'Максимум движка',
      galaxyBadge: 'Галактика',
      eloSuffix: 'Elo',
    },
    multiplayer: {
      title: 'Партия с другом 1×1',
      createTab: 'Создать комнату',
      joinTab: 'Присоединиться',
      createRoom: 'Создать партию',
      creating: 'Создание комнаты…',
      roomCode: 'Код комнаты',
      copyCode: 'Копировать код',
      copyLink: 'Копировать ссылку',
      copied: 'Скопировано!',
      waitingOpponent: 'Ожидаем соперника…',
      waitingSub: 'Отправьте код или ссылку-приглашение другу',
      shareHint: 'Партия стартует автоматически, как только друг подключится.',
      joinPlaceholder: 'Введите код (например, AB12CD)',
      joinButton: 'Войти в партию',
      connecting: 'Подключение…',
      connected: 'Соперник подключён',
      reconnecting: 'Восстановление соединения…',
      opponentLeft: 'Соперник отключился',
      opponentReady: 'Готов к игре',
      errorInvalidCode: 'Введите корректный код комнаты (4–10 символов)',
      errorPeerFailed: 'Не удалось подключиться к сети сигналинга (проверьте интернет или отключите блокировщик WebSocket)',
      errorRoomUnavailable: 'Комната не найдена или хост ещё не открыл партию',
      yourColor: 'Цвет создателя',
      randomColor: 'Случайный',
      hostLabel: 'Хост',
      guestLabel: 'Гость',
      leaveRoom: 'Выйти',
      rematchWaiting: 'Ожидаем ответа соперника на реванш…',
    },
    game: {
      yourTurn: 'Ваш ход',
      opponentTurn: 'Ход соперника',
      thinking: 'Думает…',
      handMoving: 'Переставляет фигуру…',
      evaluating: 'Оценка хода…',
      check: 'Шах!',
      white: 'Белые',
      black: 'Чёрные',
      you: 'Вы',
      friend: 'Соперник',
      flipBoard: 'Развернуть',
      offerDraw: 'Ничья',
      resign: 'Сдаться',
      newGame: 'Новая',
      menu: 'Меню',
      evalBar: 'Шкала оценки',
      movesTab: 'Ходы',
      chatTab: 'Чат',
      noMovesYet: 'Партия только началась. Сделайте первый ход.',
      copyPgn: 'Копировать PGN',
      downloadPgn: 'Скачать .pgn',
      pgnCopied: 'PGN скопирован в буфер',
      pgnDownloaded: 'Файл .pgn сохранён',
      chatPlaceholder: 'Сообщение сопернику…',
      chatSend: 'Отпр.',
      chatEmpty: 'Напишите первое сообщение сопернику',
      chatSystemConnected: 'Соперник вошёл в комнату',
      chatSystemDisconnected: 'Соединение потеряно, переподключаемся…',
      chatSystemReconnected: 'Соединение восстановлено, позиция синхронизирована',
      drawOfferSent: 'Предложение ничьей отправлено',
      drawOfferReceived: 'Соперник предлагает ничью',
      drawDeclined: 'Предложение ничьей отклонено',
      accept: 'Принять',
      decline: 'Отклонить',
      rematchOfferReceived: 'Соперник предлагает реванш со сменой цвета',
      confirmResign: 'Сдаться в текущей партии?',
      confirmNewGame: 'Начать новую партию? Текущий прогресс будет сброшен.',
      reviewModeBadge: 'Режим разбора',
      exitReview: 'К текущей позиции',
      firstMove: 'В начало',
      prevMove: 'Назад',
      nextMove: 'Вперёд',
      lastMove: 'В конец',
      accuracy: 'Точность',
      opening: 'Дебют',
      loadingScene: 'Загрузка 3D-сцены и PBR-текстур…',
      loadingEngine: 'Инициализация Stockfish 19 WASM…',
      loadingHand: 'Подготовка скелета 3D-руки…',
      sceneReady: 'Готово',
      dragIllegalHint: 'Нелегальный ход — фигура возвращена',
      promoteTitle: 'Выберите фигуру превращения',
      pieceQueen: 'Ферзь',
      pieceRook: 'Ладья',
      pieceBishop: 'Слон',
      pieceKnight: 'Конь',
      themeLight: 'Светлая',
      themeDark: 'Тёмная',
      fpsLabel: 'FPS',
    },
    settings: {
      title: 'Настройки',
      theme: 'Тема оформления и 3D-сцены',
      themeLight: 'Светлая',
      themeDark: 'Тёмная',
      themeSystem: 'Системная',
      language: 'Язык интерфейса',
      volume: 'Громкость звука',
      mute: 'Без звука',
      unmute: 'Вкл. звук',
      showEvalBar: 'Показывать Eval-bar',
      showLiveEval: 'Оценка сразу после хода',
      showBloom: 'Свечение Bloom (для Astra)',
      close: 'Готово',
      resetHint: 'Настройки сохраняются автоматически в localStorage',
    },
    gameOver: {
      victory: 'Победа!',
      defeat: 'Поражение',
      draw: 'Ничья',
      whiteWins: 'Победили белые',
      blackWins: 'Победили чёрные',
      reasonCheckmate: 'Мат',
      reasonStalemate: 'Пат',
      reasonFiftyMove: 'Правило 50 ходов',
      reasonThreefold: 'Троекратное повторение позиции',
      reasonInsufficient: 'Недостаточный материал для мата',
      reasonResign: 'Сдача партии',
      reasonDrawAgreement: 'Ничья по соглашению',
      reasonTimeout: 'Время истекло',
      accuracyTitle: 'Точность партии',
      evalChartTitle: 'График оценки позиции',
      evalChartHint: 'Нажмите на точку графика, чтобы перейти к ходу на 3D-доске',
      breakdownTitle: 'Оценка ходов',
      reviewBoard: 'Разобрать на доске',
      rematch: 'Реванш (смена цвета)',
      chooseCoach: 'Выбрать тренера',
      mainMenu: 'В меню',
      exportPgn: 'Экспорт PGN',
      analyzingGame: 'Завершение оценки последних ходов…',
    },
    moveClasses: {
      brilliant: {
        label: 'Бриллиантовый!!',
        symbol: '!!',
        desc: 'Смелая жертва фигуры, которая сохраняет или усиливает позицию',
      },
      great: {
        label: 'Отличный!',
        symbol: '!',
        desc: 'Единственный сильный ход или переломный момент партии',
      },
      best: {
        label: 'Лучший',
        symbol: '★',
        desc: 'Топ-выбор движка Stockfish 19',
      },
      excellent: {
        label: 'Прекрасный',
        symbol: '◎',
        desc: 'Почти неотличим от лучшего хода',
      },
      good: {
        label: 'Хороший',
        symbol: '✓',
        desc: 'Надёжный ход с небольшой уступкой',
      },
      book: {
        label: 'Теория',
        symbol: '📖',
        desc: 'Известный дебютный вариант',
      },
      tricky: {
        label: 'Коварный',
        symbol: '⚡',
        desc: 'Не идеальный объективно, но ставит опасную практическую проблему сопернику',
      },
      inaccuracy: {
        label: 'Неточность?!',
        symbol: '?!',
        desc: 'Небольшая потеря шансов на победу',
      },
      mistake: {
        label: 'Ошибка?',
        symbol: '?',
        desc: 'Заметно ухудшает положение',
      },
      miss: {
        label: 'Упущение',
        symbol: '✕',
        desc: 'Не наказана ошибка соперника, упущен сильный шанс',
      },
      blunder: {
        label: 'Зевок??',
        symbol: '??',
        desc: 'Грубая ошибка, резко меняющая исход партии',
      },
    },
    moveEval: {
      bestWas: 'Лучше было',
      epLoss: 'Потеря шансов',
      mateIn: 'Мат в',
      forgedSacrifice: 'Блестящая жертва материала!',
      onlyGoodMove: 'Единственный сильный ход в позиции!',
      missedChance: 'Можно было наказать ошибку соперника',
      trickyTrap: 'Создаёт хитрую угрозу сопернику',
      theoryMove: 'Ход из дебютной теории',
      engineTop: 'Идеальный ход по оценке движка',
      closeToBest: 'Практически равен лучшему ходу',
      solidChoice: 'Крепкое продолжение',
      slightSlip: 'Небольшая неточность',
      clearMistake: 'Серьёзное ослабление позиции',
      heavyBlunder: 'Решающая ошибка',
    },
  },
  en: {
    appTitle: 'Nebula Gambit',
    appSubtitle: 'Photorealistic 3D chess with rigged hand, Stockfish 19, and live move review',
    menu: {
      playCoach: 'Play vs Coach',
      playCoachSub: '8 levels: from 400 Elo to Astra (3200)',
      playFriend: 'Play with Friend',
      playFriendSub: '1v1 online via room code or link (P2P WebRTC)',
      settings: 'Settings',
      settingsSub: 'Theme, sound, language, graphics quality',
      hintDesktop: 'LMB — drag piece • RMB — orbit camera • Wheel — zoom',
      hintMobile: 'Tap / drag — move • Drag empty space — orbit • Pinch — zoom',
    },
    coaches: {
      title: 'Choose Coach',
      back: 'Menu',
      startGame: 'Start Game',
      sideLabel: 'Your color',
      sideWhite: 'White',
      sideRandom: 'Random',
      sideBlack: 'Black',
      timeLabel: 'Time control',
      noClock: 'No clock',
      tierLow: 'Club (Skill Level)',
      tierUci: 'Rated (UCI_Elo)',
      tierMax: 'Maximum engine',
      galaxyBadge: 'Galaxy',
      eloSuffix: 'Elo',
    },
    multiplayer: {
      title: '1v1 Friend Match',
      createTab: 'Create Room',
      joinTab: 'Join Room',
      createRoom: 'Create Game',
      creating: 'Creating room…',
      roomCode: 'Room Code',
      copyCode: 'Copy Code',
      copyLink: 'Copy Invite Link',
      copied: 'Copied!',
      waitingOpponent: 'Waiting for opponent…',
      waitingSub: 'Send the code or invite link to your friend',
      shareHint: 'The match starts automatically once your friend joins.',
      joinPlaceholder: 'Enter code (e.g. AB12CD)',
      joinButton: 'Join Match',
      connecting: 'Connecting…',
      connected: 'Opponent connected',
      reconnecting: 'Reconnecting…',
      opponentLeft: 'Opponent disconnected',
      opponentReady: 'Ready to play',
      errorInvalidCode: 'Enter a valid room code (4–10 characters)',
      errorPeerFailed: 'Could not reach any signaling server (check internet or WebSocket blockers)',
      errorRoomUnavailable: 'Room not found or host is not online yet',
      yourColor: 'Host color',
      randomColor: 'Random',
      hostLabel: 'Host',
      guestLabel: 'Guest',
      leaveRoom: 'Leave',
      rematchWaiting: 'Waiting for opponent rematch response…',
    },
    game: {
      yourTurn: 'Your turn',
      opponentTurn: 'Opponent turn',
      thinking: 'Thinking…',
      handMoving: 'Moving piece…',
      evaluating: 'Evaluating…',
      check: 'Check!',
      white: 'White',
      black: 'Black',
      you: 'You',
      friend: 'Opponent',
      flipBoard: 'Flip',
      offerDraw: 'Draw',
      resign: 'Resign',
      newGame: 'New',
      menu: 'Menu',
      evalBar: 'Eval bar',
      movesTab: 'Moves',
      chatTab: 'Chat',
      noMovesYet: 'Game just started. Make the first move.',
      copyPgn: 'Copy PGN',
      downloadPgn: 'Download .pgn',
      pgnCopied: 'PGN copied to clipboard',
      pgnDownloaded: '.pgn file saved',
      chatPlaceholder: 'Message opponent…',
      chatSend: 'Send',
      chatEmpty: 'Send a message to your opponent',
      chatSystemConnected: 'Opponent joined the room',
      chatSystemDisconnected: 'Connection lost, attempting reconnect…',
      chatSystemReconnected: 'Reconnected and position synchronized',
      drawOfferSent: 'Draw offer sent',
      drawOfferReceived: 'Opponent offers a draw',
      drawDeclined: 'Draw offer declined',
      accept: 'Accept',
      decline: 'Decline',
      rematchOfferReceived: 'Opponent offers a rematch (swap colors)',
      confirmResign: 'Resign the current game?',
      confirmNewGame: 'Start a new game? Current progress will be reset.',
      reviewModeBadge: 'Review Mode',
      exitReview: 'Back to live position',
      firstMove: 'First move',
      prevMove: 'Previous',
      nextMove: 'Next',
      lastMove: 'Last move',
      accuracy: 'Accuracy',
      opening: 'Opening',
      loadingScene: 'Loading 3D scene & PBR textures…',
      loadingEngine: 'Initializing Stockfish 19 WASM…',
      loadingHand: 'Preparing rigged 3D hand…',
      sceneReady: 'Ready',
      dragIllegalHint: 'Illegal move — piece returned',
      promoteTitle: 'Choose promotion piece',
      pieceQueen: 'Queen',
      pieceRook: 'Rook',
      pieceBishop: 'Bishop',
      pieceKnight: 'Knight',
      themeLight: 'Light',
      themeDark: 'Dark',
      fpsLabel: 'FPS',
    },
    settings: {
      title: 'Settings',
      theme: 'UI & 3D Scene Theme',
      themeLight: 'Light',
      themeDark: 'Dark',
      themeSystem: 'System',
      language: 'Language',
      volume: 'Sound Volume',
      mute: 'Mute',
      unmute: 'Unmute',
      showEvalBar: 'Show Eval Bar',
      showLiveEval: 'Evaluate after each move',
      showBloom: 'Bloom Glow (Astra)',
      close: 'Done',
      resetHint: 'Preferences are saved automatically in localStorage',
    },
    gameOver: {
      victory: 'Victory!',
      defeat: 'Defeat',
      draw: 'Draw',
      whiteWins: 'White wins',
      blackWins: 'Black wins',
      reasonCheckmate: 'Checkmate',
      reasonStalemate: 'Stalemate',
      reasonFiftyMove: '50-move rule',
      reasonThreefold: 'Threefold repetition',
      reasonInsufficient: 'Insufficient material',
      reasonResign: 'Resignation',
      reasonDrawAgreement: 'Draw by agreement',
      reasonTimeout: 'Time expired',
      accuracyTitle: 'Game Accuracy',
      evalChartTitle: 'Evaluation Graph',
      evalChartHint: 'Click any point to inspect that move on the 3D board',
      breakdownTitle: 'Move Breakdown',
      reviewBoard: 'Review on Board',
      rematch: 'Rematch (swap colors)',
      chooseCoach: 'Choose Coach',
      mainMenu: 'Main Menu',
      exportPgn: 'Export PGN',
      analyzingGame: 'Finishing final move evaluation…',
    },
    moveClasses: {
      brilliant: {
        label: 'Brilliant!!',
        symbol: '!!',
        desc: 'A daring piece sacrifice that keeps or improves your advantage',
      },
      great: {
        label: 'Great!',
        symbol: '!',
        desc: 'Only strong move or decisive turning point',
      },
      best: {
        label: 'Best',
        symbol: '★',
        desc: 'Stockfish 19 top choice',
      },
      excellent: {
        label: 'Excellent',
        symbol: '◎',
        desc: 'Virtually indistinguishable from the best move',
      },
      good: {
        label: 'Good',
        symbol: '✓',
        desc: 'Solid move with a minor concession',
      },
      book: {
        label: 'Book',
        symbol: '📖',
        desc: 'Established opening theory',
      },
      tricky: {
        label: 'Tricky',
        symbol: '⚡',
        desc: 'Not objectively top, yet poses a dangerous practical threat',
      },
      inaccuracy: {
        label: 'Inaccuracy?!',
        symbol: '?!',
        desc: 'Slight drop in winning chances',
      },
      mistake: {
        label: 'Mistake?',
        symbol: '?',
        desc: 'Noticeably worsens your position',
      },
      miss: {
        label: 'Miss',
        symbol: '✕',
        desc: 'Failed to punish the opponent’s error',
      },
      blunder: {
        label: 'Blunder??',
        symbol: '??',
        desc: 'Critical error that swings the outcome',
      },
    },
    moveEval: {
      bestWas: 'Best was',
      epLoss: 'EP loss',
      mateIn: 'Mate in',
      forgedSacrifice: 'Brilliant material sacrifice!',
      onlyGoodMove: 'The only strong move here!',
      missedChance: 'Missed a strong punishment',
      trickyTrap: 'Sets a tricky practical trap',
      theoryMove: 'Opening theory move',
      engineTop: 'Top engine move',
      closeToBest: 'Almost equal to the best move',
      solidChoice: 'A solid continuation',
      slightSlip: 'Minor slip',
      clearMistake: 'Clear positional or tactical error',
      heavyBlunder: 'Severe blunder',
    },
  },
};

const LANG_STORAGE_KEY = 'nebula_gambit_lang';

type LangListener = (lang: Lang) => void;

class I18nManager {
  private current: Lang;
  private listeners = new Set<LangListener>();

  constructor() {
    this.current = this.loadInitial();
  }

  private loadInitial(): Lang {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'ru' || saved === 'en') return saved;
    } catch {
      // ignore storage failures
    }
    const nav = typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : 'ru';
    return nav.startsWith('ru') ? 'ru' : 'en';
  }

  get lang(): Lang {
    return this.current;
  }

  get t(): Translations {
    return TRANSLATIONS[this.current];
  }

  setLang(lang: Lang): void {
    if (this.current === lang) return;
    this.current = lang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    for (const listener of this.listeners) {
      listener(lang);
    }
  }

  subscribe(listener: LangListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const i18n = new I18nManager();
