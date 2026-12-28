/**
 * Texts of the AI account manager that companies see, in the 10 site languages
 * (letters' footer, the account page, the unsubscribe page, replies sent without the AI).
 */
import type { Locale } from "@/lib/i18n";

type T = {
  footer: string; // under every e-mail: who writes and how to stop
  stopLink: string;
  ack: string; // reply when the AI is off or the limit is spent
  optedOut: string;
  humanSoon: string; // the owner was called in
  title: string;
  intro: string;
  score: string;
  todo: string;
  allGood: string;
  open: string;
  placeholder: string;
  send: string;
  you: string;
  bot: string;
  owner: string;
  telegram: string;
  telegramOn: string;
  email: string;
  stopTitle: string;
  stopText: string;
  stopButton: string;
  stopDone: string;
  resume: string;
  notice: string; // account notification
  thinking: string;
  welcomeSubject: string;
  followSubject: string;
};

const ru: T = {
  footer: "— ИИ-ассистент YMY (автоматическое сообщение от имени площадки ymy.ru). Напишите «человек», и подключится владелец площадки. Не хотите получать письма:",
  stopLink: "отписаться",
  ack: "Спасибо, сообщение получено. Я ИИ-ассистент YMY; передал его владельцу площадки, он ответит в ближайшее время.",
  optedOut: "Готово, больше не будем писать. Если передумаете, просто ответьте на это письмо или напишите в кабинете.",
  humanSoon: "Передал вопрос владельцу площадки, он ответит сам.",
  title: "Ваш ИИ-менеджер",
  intro: "Личный ИИ-ассистент YMY для вашей компании: подскажет, как заполнить карточки, улучшит описания товаров, ответит на вопросы о площадке и позовёт человека, когда нужно (условия сделки, споры, претензии, юридические вопросы).",
  score: "Заполненность карточек",
  todo: "Что улучшить",
  allGood: "Карточки в хорошем состоянии.",
  open: "открыть",
  placeholder: "Напишите вопрос или попросите, например: «перепиши описание товара по ТЗ»",
  send: "Отправить",
  you: "Вы",
  bot: "ИИ-ассистент",
  owner: "Владелец площадки",
  telegram: "Подключить Telegram",
  telegramOn: "Telegram подключён",
  email: "Письма приходят на",
  stopTitle: "Отписаться от писем YMY",
  stopText: "ИИ-ассистент YMY больше не будет писать компании «{name}» первым. Ответы на ваши собственные вопросы останутся.",
  stopButton: "Отписаться",
  stopDone: "Готово: письма больше не придут.",
  resume: "Снова получать сообщения",
  notice: "Новое сообщение от ИИ-менеджера",
  thinking: "Ассистент отвечает…",
  welcomeSubject: "{name}: ваш ИИ-менеджер на YMY",
  followSubject: "{name}: что осталось доделать на YMY",
};

const en: T = {
  footer: "— YMY AI assistant (automated message on behalf of the ymy.ru marketplace). Reply \"human\" to reach the marketplace owner. To stop these e-mails:",
  stopLink: "unsubscribe",
  ack: "Thank you, message received. I'm the YMY AI assistant; I've passed it to the marketplace owner, who will answer shortly.",
  optedOut: "Done, we won't write again. If you change your mind, just reply to this e-mail or write in your account.",
  humanSoon: "I've passed your question to the marketplace owner, who will answer personally.",
  title: "Your AI manager",
  intro: "YMY's personal AI assistant for your company: it helps fill in the cards, improves product descriptions, answers questions about the marketplace and calls a person when needed (deal terms, disputes, complaints, legal questions).",
  score: "Cards completeness",
  todo: "What to improve",
  allGood: "Your cards are in good shape.",
  open: "open",
  placeholder: "Ask a question or a task, e.g. \"rewrite my product description\"",
  send: "Send",
  you: "You",
  bot: "AI assistant",
  owner: "Marketplace owner",
  telegram: "Connect Telegram",
  telegramOn: "Telegram connected",
  email: "E-mails go to",
  stopTitle: "Unsubscribe from YMY e-mails",
  stopText: "The YMY AI assistant will no longer write first to “{name}”. Answers to your own questions stay.",
  stopButton: "Unsubscribe",
  stopDone: "Done: no more e-mails.",
  resume: "Receive messages again",
  notice: "New message from your AI manager",
  thinking: "The assistant is answering…",
  welcomeSubject: "{name}: your AI manager on YMY",
  followSubject: "{name}: what is left to finish on YMY",
};

const de: T = { ...en,
  footer: "— KI-Assistent von YMY (automatische Nachricht im Namen des Marktplatzes ymy.ru). Antworten Sie „Mensch“, um den Betreiber zu erreichen. Keine E-Mails mehr:",
  stopLink: "abmelden", ack: "Danke, Nachricht erhalten. Ich bin der KI-Assistent von YMY und habe sie an den Betreiber weitergegeben, der bald antwortet.",
  optedOut: "Erledigt, wir schreiben nicht mehr. Wenn Sie es sich anders überlegen, antworten Sie einfach auf diese E-Mail.", humanSoon: "Ich habe Ihre Frage an den Betreiber weitergegeben, er antwortet persönlich.",
  title: "Ihr KI-Manager", score: "Vollständigkeit der Karten", todo: "Was verbessern", send: "Senden", you: "Sie", bot: "KI-Assistent", owner: "Betreiber",
  stopTitle: "Von YMY-E-Mails abmelden", stopText: "Der KI-Assistent von YMY schreibt „{name}“ nicht mehr von sich aus an. Antworten auf Ihre eigenen Fragen bleiben.", stopButton: "Abmelden", stopDone: "Erledigt: keine E-Mails mehr.", notice: "Neue Nachricht von Ihrem KI-Manager",
  welcomeSubject: "{name}: Ihr KI-Manager bei YMY", followSubject: "{name}: was bei YMY noch fehlt" };
const es: T = { ...en,
  footer: "— Asistente de IA de YMY (mensaje automático en nombre del marketplace ymy.ru). Responda «humano» para hablar con el propietario. Para no recibir más correos:",
  stopLink: "darse de baja", ack: "Gracias, mensaje recibido. Soy el asistente de IA de YMY; lo he pasado al propietario, que responderá pronto.",
  optedOut: "Hecho, no volveremos a escribir. Si cambia de opinión, responda a este correo.", humanSoon: "He pasado su pregunta al propietario del marketplace, que responderá personalmente.",
  title: "Su gestor de IA", score: "Completitud de las fichas", todo: "Qué mejorar", send: "Enviar", you: "Usted", bot: "Asistente de IA", owner: "Propietario",
  stopTitle: "Darse de baja de los correos de YMY", stopText: "El asistente de IA de YMY ya no escribirá primero a «{name}». Las respuestas a sus propias preguntas se mantienen.", stopButton: "Darse de baja", stopDone: "Hecho: no recibirá más correos.", notice: "Nuevo mensaje de su gestor de IA",
  welcomeSubject: "{name}: su gestor de IA en YMY", followSubject: "{name}: lo que falta por completar en YMY" };
const it: T = { ...en,
  footer: "— Assistente IA di YMY (messaggio automatico per conto del marketplace ymy.ru). Risponda «umano» per parlare con il titolare. Per non ricevere più e-mail:",
  stopLink: "annulla iscrizione", ack: "Grazie, messaggio ricevuto. Sono l'assistente IA di YMY; l'ho inoltrato al titolare, che risponderà a breve.",
  optedOut: "Fatto, non scriveremo più. Se cambia idea, risponda a questa e-mail.", humanSoon: "Ho inoltrato la sua domanda al titolare, che risponderà di persona.",
  title: "Il suo manager IA", score: "Completezza delle schede", todo: "Cosa migliorare", send: "Invia", you: "Lei", bot: "Assistente IA", owner: "Titolare",
  stopTitle: "Annulla l'iscrizione alle e-mail di YMY", stopText: "L'assistente IA di YMY non scriverà più per primo a «{name}». Le risposte alle sue domande restano.", stopButton: "Annulla iscrizione", stopDone: "Fatto: nessuna altra e-mail.", notice: "Nuovo messaggio dal suo manager IA",
  welcomeSubject: "{name}: il suo manager IA su YMY", followSubject: "{name}: cosa manca su YMY" };
const fr: T = { ...en,
  footer: "— Assistant IA de YMY (message automatique au nom de la place de marché ymy.ru). Répondez « humain » pour joindre le responsable. Pour ne plus recevoir d'e-mails :",
  stopLink: "se désinscrire", ack: "Merci, message reçu. Je suis l'assistant IA de YMY ; je l'ai transmis au responsable, qui répondra rapidement.",
  optedOut: "C'est fait, nous n'écrirons plus. Si vous changez d'avis, répondez simplement à cet e-mail.", humanSoon: "J'ai transmis votre question au responsable, qui répondra personnellement.",
  title: "Votre gestionnaire IA", score: "Complétude des fiches", todo: "À améliorer", send: "Envoyer", you: "Vous", bot: "Assistant IA", owner: "Responsable",
  stopTitle: "Se désinscrire des e-mails YMY", stopText: "L'assistant IA de YMY n'écrira plus le premier à « {name} ». Les réponses à vos propres questions restent.", stopButton: "Se désinscrire", stopDone: "C'est fait : plus d'e-mails.", notice: "Nouveau message de votre gestionnaire IA",
  welcomeSubject: "{name} : votre gestionnaire IA sur YMY", followSubject: "{name} : ce qu'il reste à faire sur YMY" };
const tr: T = { ...en,
  footer: "— YMY yapay zekâ asistanı (ymy.ru pazar yeri adına otomatik mesaj). Platform sahibine ulaşmak için «insan» yazın. E-posta almak istemiyorsanız:",
  stopLink: "abonelikten çık", ack: "Teşekkürler, mesajınız alındı. Ben YMY yapay zekâ asistanıyım; mesajı platform sahibine ilettim, kısa sürede yanıt verecek.",
  optedOut: "Tamam, artık yazmayacağız. Fikrinizi değiştirirseniz bu e-postayı yanıtlamanız yeterli.", humanSoon: "Sorunuzu platform sahibine ilettim, kendisi yanıt verecek.",
  title: "Yapay zekâ yöneticiniz", score: "Kartların doluluk oranı", todo: "Neler iyileştirilmeli", send: "Gönder", you: "Siz", bot: "YZ asistanı", owner: "Platform sahibi",
  stopTitle: "YMY e-postalarından çık", stopText: "YMY yapay zekâ asistanı artık «{name}» firmasına ilk yazan olmayacak. Kendi sorularınıza yanıtlar sürer.", stopButton: "Abonelikten çık", stopDone: "Tamam: artık e-posta gelmeyecek.", notice: "Yapay zekâ yöneticinizden yeni mesaj",
  welcomeSubject: "{name}: YMY'deki yapay zekâ yöneticiniz", followSubject: "{name}: YMY'de tamamlanması gerekenler" };
const pt: T = { ...en,
  footer: "— Assistente de IA da YMY (mensagem automática em nome do marketplace ymy.ru). Responda «humano» para falar com o responsável. Para não receber mais e-mails:",
  stopLink: "cancelar inscrição", ack: "Obrigado, mensagem recebida. Sou o assistente de IA da YMY; encaminhei ao responsável, que responderá em breve.",
  optedOut: "Pronto, não escreveremos mais. Se mudar de ideia, basta responder a este e-mail.", humanSoon: "Encaminhei sua pergunta ao responsável, que responderá pessoalmente.",
  title: "Seu gerente de IA", score: "Preenchimento das fichas", todo: "O que melhorar", send: "Enviar", you: "Você", bot: "Assistente de IA", owner: "Responsável",
  stopTitle: "Cancelar e-mails da YMY", stopText: "O assistente de IA da YMY não escreverá mais primeiro para «{name}». As respostas às suas próprias perguntas continuam.", stopButton: "Cancelar inscrição", stopDone: "Pronto: sem mais e-mails.", notice: "Nova mensagem do seu gerente de IA",
  welcomeSubject: "{name}: seu gerente de IA na YMY", followSubject: "{name}: o que falta concluir na YMY" };
const zh: T = { ...en,
  footer: "— YMY 人工智能助手（代表 ymy.ru 平台自动发送）。回复“人工”即可联系平台负责人。不想再收到邮件：",
  stopLink: "退订", ack: "谢谢，消息已收到。我是 YMY 人工智能助手，已转交平台负责人，他会尽快回复。",
  optedOut: "好的，我们不会再写信。如改变主意，直接回复此邮件即可。", humanSoon: "已将您的问题转交平台负责人，他会亲自回复。",
  title: "您的人工智能经理", score: "资料完整度", todo: "需要改进", send: "发送", you: "您", bot: "人工智能助手", owner: "平台负责人",
  stopTitle: "退订 YMY 邮件", stopText: "YMY 人工智能助手将不再主动联系“{name}”。对您本人问题的回复保留。", stopButton: "退订", stopDone: "完成：不会再收到邮件。", notice: "人工智能经理的新消息",
  welcomeSubject: "{name}：您在 YMY 的人工智能经理", followSubject: "{name}：在 YMY 还需完成的事项" };
const ar: T = { ...en,
  footer: "— مساعد YMY بالذكاء الاصطناعي (رسالة تلقائية نيابةً عن منصة ymy.ru). اكتب «إنسان» للتواصل مع مالك المنصة. لإيقاف الرسائل:",
  stopLink: "إلغاء الاشتراك", ack: "شكرًا، تم استلام الرسالة. أنا مساعد YMY بالذكاء الاصطناعي؛ أحلتها إلى مالك المنصة وسيرد قريبًا.",
  optedOut: "تم، لن نراسلكم مجددًا. إذا غيّرتم رأيكم فقط ردّوا على هذه الرسالة.", humanSoon: "أحلت سؤالكم إلى مالك المنصة وسيرد بنفسه.",
  title: "مديركم بالذكاء الاصطناعي", score: "اكتمال البطاقات", todo: "ما يجب تحسينه", send: "إرسال", you: "أنتم", bot: "المساعد الذكي", owner: "مالك المنصة",
  stopTitle: "إلغاء الاشتراك في رسائل YMY", stopText: "لن يبادر مساعد YMY بمراسلة «{name}» بعد الآن. تبقى الردود على أسئلتكم.", stopButton: "إلغاء الاشتراك", stopDone: "تم: لن تصلكم رسائل.", notice: "رسالة جديدة من مديركم الذكي",
  welcomeSubject: "{name}: مديركم بالذكاء الاصطناعي على YMY", followSubject: "{name}: ما تبقى لإكماله على YMY" };

const ALL: Record<Locale, T> = { ru, en, de, es, it, fr, tr, pt, zh, ar };
export const mt = (lang: string): T => ALL[lang as Locale] ?? en;

/** Language the bot writes in, by the company's country (site languages only; others get English). */
const BY_COUNTRY: Record<string, Locale> = {
  RU: "ru", BY: "ru", KZ: "ru", KG: "ru", UZ: "ru", TJ: "ru", AM: "ru", AZ: "ru", MD: "ru", TM: "ru",
  CN: "zh", TW: "zh", HK: "zh", MO: "zh", SG: "en",
  DE: "de", AT: "de", CH: "de", LI: "de",
  ES: "es", MX: "es", AR: "es", CO: "es", CL: "es", PE: "es", VE: "es", EC: "es", UY: "es", PY: "es", BO: "es", CR: "es", PA: "es", DO: "es", GT: "es", HN: "es", SV: "es", NI: "es", CU: "es",
  IT: "it", SM: "it", FR: "fr", BE: "fr", LU: "fr", MC: "fr", SN: "fr", CI: "fr", CM: "fr", TN: "fr", DZ: "ar", MA: "fr",
  TR: "tr", PT: "pt", BR: "pt", AO: "pt", MZ: "pt",
  SA: "ar", AE: "ar", EG: "ar", IQ: "ar", JO: "ar", KW: "ar", QA: "ar", OM: "ar", BH: "ar", LB: "ar", LY: "ar", SY: "ar", YE: "ar", SD: "ar",
};
export const langForCountry = (country?: string | null): Locale => (country && BY_COUNTRY[country.toUpperCase()]) || "en";
