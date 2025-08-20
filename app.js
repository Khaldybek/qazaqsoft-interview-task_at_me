// ========== Константы и ключи хранилища ==========
const STORAGE_KEYS = {
  STATE: "quiz.state.v1",
};
const DATA_URL = "./data/questions.json";

// ========== Модели ==========
/**
 * @typedef {{ id: string; text: string; options: string[]; correctIndex: number; topic?: string }} QuestionDTO
 * @typedef {{ title: string; timeLimitSec: number; passThreshold: number; questions: QuestionDTO[] }} QuizDTO
 */

class Question {
  /** @param {QuestionDTO} dto */
  constructor(dto) {
    this.id = dto.id;
    this.text = dto.text;
    this.options = dto.options;
    this.correctIndex = dto.correctIndex;
    this.topic = dto.topic ?? null;
  }
}

// ========== Сервисы ==========
class StorageService {
  static saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error('Ошибка сохранения состояния:', error);
      return false;
    }
  }

  static loadState() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.STATE);
      if (data) {
        return JSON.parse(data);
      }
      return null;
    } catch (error) {
      console.error('Ошибка загрузки состояния:', error);
      return null;
    }
  }

  static clear() {
    try {
      localStorage.removeItem(STORAGE_KEYS.STATE);
      return true;
    } catch (error) {
      console.error('Ошибка очистки состояния:', error);
      return false;
    }
  }
}

// ========== Движок теста ==========
class QuizEngine {
  /** @param {QuizDTO} quiz */
  constructor(quiz) {
    this.title = quiz.title;
    this.timeLimitSec = quiz.timeLimitSec;
    this.passThreshold = quiz.passThreshold;
    this.questions = quiz.questions.map((q) => new Question(q));
    
    // Перемешиваем вопросы для разнообразия
    this.shuffleQuestions();

    this.currentIndex = 0;
    /** @type {Record<string, number|undefined>} */
    this.answers = {}; // questionId -> selectedIndex
    this.remainingSec = quiz.timeLimitSec;
    this.isFinished = false;
    
    // Аналитика времени
    this.startTime = Date.now();
    this.questionStartTime = Date.now();
    this.timePerQuestion = {};
  }

  get length() {
    return this.questions.length;
  }
  get currentQuestion() {
    return this.questions[this.currentIndex];
  }

  /** Перемешивание вопросов */
  shuffleQuestions() {
    for (let i = this.questions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.questions[i], this.questions[j]] = [this.questions[j], this.questions[i]];
    }
  }

  /** @param {number} index */
  goTo(index) {
    if (index >= 0 && index < this.questions.length) {
      // Сохраняем время на предыдущем вопросе
      this.saveQuestionTime();
      
      this.currentIndex = index;
      this.questionStartTime = Date.now();
      return true;
    }
    return false;
  }

  next() {
    if (this.currentIndex < this.questions.length - 1) {
      this.saveQuestionTime();
      this.currentIndex++;
      this.questionStartTime = Date.now();
      return true;
    }
    return false;
  }

  prev() {
    if (this.currentIndex > 0) {
      this.saveQuestionTime();
      this.currentIndex--;
      this.questionStartTime = Date.now();
      return true;
    }
    return false;
  }

  /** Сохранение времени на вопросе */
  saveQuestionTime() {
    const questionId = this.questions[this.currentIndex].id;
    const timeSpent = Math.round((Date.now() - this.questionStartTime) / 1000);
    
    if (!this.timePerQuestion[questionId]) {
      this.timePerQuestion[questionId] = 0;
    }
    this.timePerQuestion[questionId] += timeSpent;
  }

  /** @param {number} optionIndex */
  select(optionIndex) {
    if (optionIndex >= 0 && optionIndex < this.currentQuestion.options.length) {
      this.answers[this.currentQuestion.id] = optionIndex;
      return true;
    }
    return false;
  }

  getSelectedIndex() {
    return this.answers[this.currentQuestion.id];
  }

  tick() {
    if (this.remainingSec > 0) {
      this.remainingSec--;
      if (this.remainingSec === 0) {
        this.isFinished = true;
      }
    }
  }

  finish() {
    this.isFinished = true;
    this.saveQuestionTime(); // Сохраняем время на последнем вопросе
    
    let correct = 0;
    let total = this.questions.length;
    
    this.questions.forEach(question => {
      const selectedIndex = this.answers[question.id];
      if (selectedIndex !== undefined && selectedIndex === question.correctIndex) {
        correct++;
      }
    });
    
    const percent = total > 0 ? correct / total : 0;
    const passed = percent >= this.passThreshold;
    
    // Общее время прохождения теста
    const totalTime = Math.round((Date.now() - this.startTime) / 1000);
    
    return {
      correct,
      total,
      percent,
      passed,
      totalTime,
      timePerQuestion: this.timePerQuestion
    };
  }

  /** Восстановление/выгрузка состояния для localStorage */
  toState() {
    return {
      currentIndex: this.currentIndex,
      answers: { ...this.answers },
      remainingSec: this.remainingSec,
      isFinished: this.isFinished,
      startTime: this.startTime,
      questionStartTime: this.questionStartTime,
      timePerQuestion: { ...this.timePerQuestion }
    };
  }

  /** @param {any} state */
  static fromState(quiz, state) {
    const engine = new QuizEngine(quiz);
    
    if (state && typeof state === 'object') {
      if (typeof state.currentIndex === 'number' && state.currentIndex >= 0 && state.currentIndex < quiz.questions.length) {
        engine.currentIndex = state.currentIndex;
      }
      
      if (state.answers && typeof state.answers === 'object') {
        engine.answers = { ...state.answers };
      }
      
      if (typeof state.remainingSec === 'number' && state.remainingSec >= 0) {
        engine.remainingSec = state.remainingSec;
      }
      
      if (typeof state.isFinished === 'boolean') {
        engine.isFinished = state.isFinished;
      }
      
      if (typeof state.startTime === 'number') {
        engine.startTime = state.startTime;
      }
      
      if (typeof state.questionStartTime === 'number') {
        engine.questionStartTime = state.questionStartTime;
      }
      
      if (state.timePerQuestion && typeof state.timePerQuestion === 'object') {
        engine.timePerQuestion = { ...state.timePerQuestion };
      }
    }
    
    return engine;
  }
}

// ========== DOM-утилиты ==========
const $ = (sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
const els = {
  title: $("#quiz-title"),
  progress: $("#progress"),
  timer: $("#timer"),
  qSection: $("#question-section"),
  qText: $("#question-text"),
  form: $("#options-form"),
  btnPrev: $("#btn-prev"),
  btnNext: $("#btn-next"),
  btnFinish: $("#btn-finish"),
  result: $("#result-section"),
  resultSummary: $("#result-summary"),
  btnReview: $("#btn-review"),
  btnRestart: $("#btn-restart"),
};

let engine = /** @type {QuizEngine|null} */ (null);
let timerId = /** @type {number|undefined} */ (undefined);
let reviewMode = false;
let keyboardHintsShown = {
  arrows: false,
  space: false,
  enter: false
};

// ========== Уведомления ==========
function showNotification(message, type = 'info') {
  // Удаляем существующие уведомления
  const existingNotifications = document.querySelectorAll('.notification');
  existingNotifications.forEach(n => n.remove());
  
  const notification = document.createElement('div');
  notification.className = `notification notification-${type}`;
  notification.innerHTML = `
    <div class="notification-content">
      <span class="notification-message">${message}</span>
      <button class="notification-close">&times;</button>
    </div>
  `;
  
  // Добавляем в начало body
  document.body.insertBefore(notification, document.body.firstChild);
  
  // Автоматически скрываем через 5 секунд
  setTimeout(() => {
    if (notification.parentNode) {
      notification.classList.add('fade-out');
      setTimeout(() => notification.remove(), 300);
    }
  }, 5000);
  
  // Обработчик закрытия
  notification.querySelector('.notification-close').addEventListener('click', () => {
    notification.classList.add('fade-out');
    setTimeout(() => notification.remove(), 300);
  });
  
  // Анимация появления
  setTimeout(() => notification.classList.add('show'), 100);
}

// ========== Инициализация ==========
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const quiz = await loadQuiz();
    els.title.textContent = quiz.title;

    const saved = StorageService.loadState();
    if (saved) {
      engine = QuizEngine.fromState(quiz, saved);
      // Если тест уже завершён, показываем результат
      if (engine.isFinished) {
        const summary = engine.finish();
        renderResult(summary);
        showNotification('Тест восстановлен из сохранённого состояния.', 'info');
      } else {
        showNotification('Прогресс теста восстановлен. Продолжайте с того места, где остановились.', 'info');
      }
    } else {
      engine = new QuizEngine(quiz);
      showNotification('Тест загружен. Удачи!', 'info');
      
      // Показываем подсказку для новых пользователей
      setTimeout(() => {
        showNotification('💡 Подсказка: Вы можете вернуться к предыдущим вопросам и изменить ответы.', 'info');
      }, 2000);
      
      // Показываем подсказку о клавиатуре
      setTimeout(() => {
        showNotification('⌨️ Подсказка: Используйте стрелки ← → для навигации, пробел для выбора ответа.', 'info');
      }, 5000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('💡 Подсказка: Вопросы перемешиваются при каждом запуске для разнообразия.', 'info');
      }, 68000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('🎯 Подсказка: Не торопитесь! Внимательно читайте вопросы и варианты ответов.', 'info');
      }, 71000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('🚀 Подсказка: Удачи! Вы справитесь с тестом!', 'success');
      }, 62000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('🎉 Готовы начать? Выберите ответ и нажмите "Далее" или используйте клавиатуру!', 'success');
      }, 65000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('💡 Подсказка: Вопросы перемешиваются при каждом запуске для разнообразия.', 'info');
      }, 68000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('🎯 Подсказка: Цель - набрать минимум 70% правильных ответов для прохождения теста.', 'info');
      }, 11000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('⏰ Подсказка: У вас есть 5 минут на прохождение теста. Следите за таймером!', 'info');
      }, 14000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('💾 Подсказка: Ваш прогресс автоматически сохраняется. Можете закрыть браузер и вернуться позже.', 'info');
      }, 17000);
      
      // Показываем подсказку о клавиатуре при первом запуске
      setTimeout(() => {
        showNotification('🔍 Подсказка: После завершения теста вы можете просмотреть все ответы и время на каждый вопрос.', 'info');
      }, 20000);
    }

    bindEvents();
    renderAll();

    // Запускаем таймер только если тест не завершён
    if (!engine.isFinished) {
      startTimer();
    }
  } catch (error) {
    console.error('Ошибка инициализации:', error);
    els.title.textContent = 'Ошибка загрузки теста';
    els.qText.textContent = 'Не удалось загрузить тест. Попробуйте обновить страницу.';
    showNotification('Ошибка загрузки теста. Проверьте подключение к интернету.', 'error');
  }
});

async function loadQuiz() {
  try {
    // Загружаем JSON с вопросами
    const res = await fetch(DATA_URL);
    
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    
    /** @type {QuizDTO} */
    const data = await res.json();
    
    // Расширенная валидация формата
    if (!data || typeof data !== 'object') {
      throw new Error("Некорректная структура данных теста");
    }
    
    if (!data.title || typeof data.title !== 'string') {
      throw new Error("Отсутствует или некорректен заголовок теста");
    }
    
    if (!Array.isArray(data.questions) || data.questions.length === 0) {
      throw new Error("Отсутствуют вопросы в тесте");
    }
    
    if (typeof data.timeLimitSec !== 'number' || data.timeLimitSec <= 0) {
      throw new Error("Некорректное ограничение времени");
    }
    
    if (typeof data.passThreshold !== 'number' || data.passThreshold < 0 || data.passThreshold > 1) {
      throw new Error("Некорректный порог прохождения");
    }
    
    // Валидация каждого вопроса
    data.questions.forEach((question, index) => {
      if (!question.id || typeof question.id !== 'string') {
        throw new Error(`Вопрос ${index + 1}: отсутствует или некорректен ID`);
      }
      
      if (!question.text || typeof question.text !== 'string') {
        throw new Error(`Вопрос ${index + 1}: отсутствует или некорректен текст`);
      }
      
      if (!Array.isArray(question.options) || question.options.length < 2) {
        throw new Error(`Вопрос ${index + 1}: недостаточно вариантов ответа`);
      }
      
      if (typeof question.correctIndex !== 'number' || 
          question.correctIndex < 0 || 
          question.correctIndex >= question.options.length) {
        throw new Error(`Вопрос ${index + 1}: некорректный индекс правильного ответа`);
      }
    });
    
    return data;
  } catch (error) {
    console.error('Ошибка загрузки теста:', error);
    throw new Error(`Не удалось загрузить тест: ${error.message}`);
  }
}

// ========== Таймер ==========
function startTimer() {
  stopTimer();
  timerId = window.setInterval(() => {
    if (engine && !engine.isFinished) {
      engine.tick();
      persist();
      renderAll();
      
      // Если время истекло, завершаем тест
      if (engine.isFinished) {
        stopTimer();
        const summary = engine.finish();
        renderResult(summary);
        persist();
        
        // Показываем уведомление об истечении времени
        showNotification('Время истекло! Тест завершен автоматически.', 'warning');
      }
    } else {
      stopTimer();
    }
  }, 1000);
}
function stopTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = undefined;
  }
}

// ========== События ==========
function bindEvents() {
  els.btnPrev.addEventListener("click", () => {
    if (engine && !engine.isFinished) {
      engine.prev();
      persist();
      renderAll();
      
      // Показываем подсказку при возврате
      if (engine.currentIndex > 0) {
        showNotification('Вы можете изменить свой ответ на этот вопрос.', 'info');
      }
    }
  });

  els.btnNext.addEventListener("click", () => {
    if (engine && !engine.isFinished) {
      engine.next();
      persist();
      renderAll();
      
      // Показываем подсказку при переходе вперед
      if (engine.currentIndex < engine.length - 1) {
        showNotification('Не забудьте ответить на вопрос перед переходом дальше.', 'info');
      }
      
      // Показываем подсказку о возможности возврата
      if (engine.currentIndex > 0) {
        setTimeout(() => {
          showNotification('💡 Вы можете вернуться к предыдущим вопросам и изменить ответы.', 'info');
        }, 1000);
      }
    }
  });

  els.btnFinish.addEventListener("click", () => {
    if (engine && !engine.isFinished) {
      // Проверяем, все ли вопросы отвечены
      const answeredCount = Object.keys(engine.answers).length;
      const totalQuestions = engine.length;
      
      if (answeredCount < totalQuestions) {
        const unansweredCount = totalQuestions - answeredCount;
        showNotification(`Внимание! У вас ${unansweredCount} неотвеченных вопросов. Вы уверены, что хотите завершить тест?`, 'warning');
        
        // Показываем подтверждение
        if (confirm(`У вас ${unansweredCount} неотвеченных вопросов. Завершить тест?`)) {
          const summary = engine.finish();
          if (summary) {
            stopTimer();
            renderResult(summary);
            persist();
            
            // Показываем уведомление о результате
            const status = summary.passed ? 'Поздравляем! Тест пройден!' : 'Тест не пройден. Попробуйте еще раз.';
            showNotification(status, summary.passed ? 'success' : 'warning');
          }
        }
      } else {
        const summary = engine.finish();
        if (summary) {
          stopTimer();
          renderResult(summary);
          persist();
          
          // Показываем уведомление о результате
          const status = summary.passed ? 'Поздравляем! Тест пройден!' : 'Тест не пройден. Попробуйте еще раз.';
          showNotification(status, summary.passed ? 'success' : 'warning');
        }
      }
    }
  });
  
  // Показываем подсказку о возможности досрочного завершения
  els.btnFinish.addEventListener("mouseenter", () => {
    if (engine && !engine.isFinished) {
      const answeredCount = Object.keys(engine.answers).length;
      const totalQuestions = engine.length;
      
      if (answeredCount < totalQuestions) {
        showNotification('💡 Вы можете завершить тест досрочно, даже если не ответили на все вопросы.', 'info');
      }
    }
  });

  els.btnReview.addEventListener("click", () => {
    reviewMode = true;
    renderAll();
    showNotification('Режим просмотра активирован. Вы можете увидеть правильные ответы и время на каждый вопрос.', 'info');
  });

  els.btnRestart.addEventListener("click", () => {
    StorageService.clear();
    reviewMode = false;
    keyboardHintsShown = {
      arrows: false,
      space: false,
      enter: false
    };
    window.location.reload();
  });

  els.form.addEventListener("change", (e) => {
    if (engine && !engine.isFinished) {
      const target = /** @type {HTMLInputElement} */ (e.target);
      if (target?.name === "option") {
        const idx = Number(target.value);
        engine.select(idx);
        persist();
        renderNav();
        
        // Показываем подсказку о возможности изменения
        showNotification('Ответ сохранён. Вы можете изменить его в любой момент.', 'info');
      }
    }
  });
  
  // Обработка клавиатуры
  document.addEventListener("keydown", (e) => {
    if (!engine || engine.isFinished) return;
    
    switch (e.key) {
      case "ArrowLeft":
        if (engine.currentIndex > 0) {
          e.preventDefault();
          els.btnPrev.click();
          if (!keyboardHintsShown.arrows) {
            showNotification('⌨️ Используйте стрелки ← → для навигации по вопросам', 'info');
            keyboardHintsShown.arrows = true;
          }
        }
        break;
      case "ArrowRight":
        if (engine.currentIndex < engine.length - 1) {
          e.preventDefault();
          els.btnNext.click();
          if (!keyboardHintsShown.arrows) {
            showNotification('⌨️ Используйте стрелки ← → для навигации по вопросам', 'info');
            keyboardHintsShown.arrows = true;
          }
        }
        break;
      case " ":
        e.preventDefault();
        // Выбираем первый неотмеченный вариант или переключаем текущий
        const currentSelected = engine.getSelectedIndex();
        const options = els.form.querySelectorAll('input[type="radio"]');
        if (currentSelected !== undefined && currentSelected < options.length - 1) {
          options[currentSelected + 1].click();
        } else if (options.length > 0) {
          options[0].click();
        }
        if (!keyboardHintsShown.space) {
          showNotification('⌨️ Используйте пробел для выбора вариантов ответа', 'info');
          keyboardHintsShown.space = true;
        }
        break;
      case "Enter":
        if (engine.currentIndex === engine.length - 1) {
          e.preventDefault();
          els.btnFinish.click();
        } else {
          e.preventDefault();
          els.btnNext.click();
        }
        if (!keyboardHintsShown.enter) {
          showNotification('⌨️ Используйте Enter для перехода к следующему вопросу', 'info');
          keyboardHintsShown.enter = true;
        }
        break;
    }
  });
}

// ========== Рендер ==========
function renderAll() {
  if (engine) {
    renderProgress();
    renderTimer();
    renderQuestion();
    renderNav();
  }
}

function renderProgress() {
  if (engine) {
    const current = engine.currentIndex + 1;
    const total = engine.length;
    const percentage = Math.round((current / total) * 100);
    
    // Вычисляем статистику ответов
    const answeredCount = Object.keys(engine.answers).length;
    const answeredPercent = Math.round((answeredCount / total) * 100);
    
    els.progress.innerHTML = `
      <span>Вопрос ${current} из ${total}</span>
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${percentage}%"></div>
      </div>
      <span class="progress-percent">${percentage}%</span>
      <div class="progress-stats">
        <span class="answered">Отвечено: ${answeredCount}/${total} (${answeredPercent}%)</span>
      </div>
    `;
  }
}

function renderTimer() {
  if (engine) {
    const sec = engine.remainingSec ?? 0;
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = Math.floor(sec % 60).toString().padStart(2, "0");
    
    // Добавляем предупреждение о скором окончании времени
    let timerClass = '';
    let timerText = `${m}:${s}`;
    
    if (sec <= 30 && sec > 0) {
      timerClass = 'warning';
      timerText = `⚠️ ${m}:${s}`;
    } else if (sec <= 10 && sec > 0) {
      timerClass = 'danger';
      timerText = `🚨 ${m}:${s}`;
    }
    
    // Добавляем статистику по времени
    const totalTime = engine.timeLimitSec;
    const elapsedTime = totalTime - sec;
    const avgTimePerQuestion = elapsedTime > 0 ? Math.round(elapsedTime / (engine.currentIndex + 1)) : 0;
    const estimatedRemaining = avgTimePerQuestion * (engine.length - engine.currentIndex - 1);
    
    els.timer.innerHTML = `
      <div class="timer-main">
        <span class="${timerClass}">${timerText}</span>
      </div>
      <div class="timer-stats">
        <span class="avg-time">Среднее: ${avgTimePerQuestion}с</span>
        <span class="estimated">Осталось ~${Math.round(estimatedRemaining / 60)}м ${estimatedRemaining % 60}с</span>
      </div>
    `;
    
    // Добавляем визуальное предупреждение
    els.timer.className = timerClass ? `timer-${timerClass}` : '';
  }
}

function renderQuestion() {
  if (engine && engine.currentQuestion) {
    const q = engine.currentQuestion;
    els.qText.textContent = q.text;

    els.form.innerHTML = "";
    q.options.forEach((opt, i) => {
      const id = `opt-${q.id}-${i}`;
      const wrapper = document.createElement("label");
      wrapper.className = "option";
      
      if (reviewMode) {
        const chosen = engine.answers[q.id];
        if (i === q.correctIndex) wrapper.classList.add("correct");
        if (chosen === i && i !== q.correctIndex) wrapper.classList.add("incorrect");
        
        // Добавляем время на вопрос в режиме просмотра
        if (i === 0) { // Добавляем только к первому варианту
          const timeSpent = engine.timePerQuestion[q.id] || 0;
          const timeInfo = document.createElement('div');
          timeInfo.className = 'question-time';
          timeInfo.textContent = `Время на вопрос: ${timeSpent} сек`;
          wrapper.appendChild(timeInfo);
        }
      }

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "option";
      input.value = String(i);
      input.id = id;
      input.checked = engine.getSelectedIndex() === i;

      const span = document.createElement("span");
      span.textContent = opt;

      wrapper.appendChild(input);
      wrapper.appendChild(span);
      els.form.appendChild(wrapper);
    });
  }
}

function renderNav() {
  if (engine) {
    const hasSelection = Number.isInteger(engine.getSelectedIndex());
    els.btnPrev.disabled = engine.currentIndex === 0 || engine.isFinished;
    els.btnNext.disabled = !(engine.currentIndex < engine.length - 1 && hasSelection) || engine.isFinished;
    els.btnFinish.disabled = !(engine.currentIndex === engine.length - 1 && hasSelection) || engine.isFinished;
  }
}

function renderResult(summary) {
  els.result.classList.remove("hidden");
  
  const pct = Math.round(summary.percent * 100);
  const status = summary.passed ? "Пройден" : "Не пройден";
  const statusClass = summary.passed ? "passed" : "failed";
  
  // Форматируем время
  const minutes = Math.floor(summary.totalTime / 60);
  const seconds = summary.totalTime % 60;
  const timeStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;
  
  els.resultSummary.innerHTML = `
    <div class="result-main ${statusClass}">
      <div class="score">${summary.correct} / ${summary.total} (${pct}%)</div>
      <div class="status">${status}</div>
      <div class="time">Время: ${timeStr}</div>
    </div>
  `;
  
  // Добавляем детальную аналитику
  renderDetailedResults(summary);
}

function renderDetailedResults(summary) {
  const detailSection = document.createElement('section');
  detailSection.className = 'card result-details';
  
  // Группируем вопросы по темам для статистики
  const topicStats = getTopicStatistics();
  
  let topicStatsHTML = '';
  if (Object.keys(topicStats).length > 0) {
    topicStatsHTML = `
      <div class="topic-stats">
        <h4>Статистика по темам</h4>
        ${Object.entries(topicStats).map(([topic, stats]) => `
          <div class="topic-item">
            <span class="topic-name">${topic}</span>
            <span class="topic-score">${stats.correct}/${stats.total} (${Math.round(stats.percent * 100)}%)</span>
          </div>
        `).join('')}
      </div>
    `;
  }
  
  detailSection.innerHTML = `
    <h3>Детальная аналитика</h3>
    <div class="analytics">
      <div class="analytics-item">
        <span class="label">Общее время:</span>
        <span class="value">${Math.floor(summary.totalTime / 60)} мин ${summary.totalTime % 60} сек</span>
      </div>
      <div class="analytics-item">
        <span class="label">Среднее время на вопрос:</span>
        <span class="value">${Math.round(summary.totalTime / summary.total)} сек</span>
      </div>
      <div class="analytics-item">
        <span class="label">Порог прохождения:</span>
        <span class="value">${Math.round(summary.passThreshold * 100)}%</span>
      </div>
    </div>
    ${topicStatsHTML}
  `;
  
  // Вставляем после основного результата
  els.result.appendChild(detailSection);
}

function getTopicStatistics() {
  if (!engine) return {};
  
  const topicStats = {};
  
  engine.questions.forEach(question => {
    const topic = question.topic || 'Общие вопросы';
    const selectedIndex = engine.answers[question.id];
    const isCorrect = selectedIndex !== undefined && selectedIndex === question.correctIndex;
    
    if (!topicStats[topic]) {
      topicStats[topic] = { correct: 0, total: 0, percent: 0 };
    }
    
    topicStats[topic].total++;
    if (isCorrect) {
      topicStats[topic].correct++;
    }
  });
  
  // Вычисляем проценты
  Object.values(topicStats).forEach(stats => {
    stats.percent = stats.total > 0 ? stats.correct / stats.total : 0;
  });
  
  return topicStats;
}

// ========== Persist ==========
function persist() {
  if (engine) {
    try {
      const snapshot = engine.toState();
      StorageService.saveState(snapshot);
    } catch (error) {
      console.error('Ошибка сохранения состояния:', error);
    }
  }
}
