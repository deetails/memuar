/**
 * The shape rules from the mask_transcript v2.3 rulebook, as JavaScript regular expressions: contacts, sums, dates,
 * addresses, cities, universities, employers, legal entities and titles. Most work for every language; the ones for
 * Russian word shapes say so. Word edges use letter classes, not \b, because \b does not know Cyrillic.
 */

const LB = '(?<![\\p{L}\\p{N}_\\[\\]-])'
const RB = '(?![\\p{L}\\p{N}_\\]-])'
const ru = (p: string, flags = '') => new RegExp(p, flags + 'gu')

export const EMAIL_RE = ru('[\\w.+-]+@[\\w-]+\\.[\\w.-]+')
// a trailing sentence dot is not part of the link (it stays, so the next word is a sentence's start)
// a link; one following sentence dot is left out (it ends the sentence, so the next word starts one)
export const URL_RE = ru('(?:https?://|www\\.)\\S+|(?<![\\w.])(?:[\\w-]+\\.)+[a-zа-яё]{2,6}(?:/\\S*)?', 'i')
export const TRAIL_DOT = ru('\\.$')
export const HANDLE_RE = ru('(?<![\\w@])@[\\w.]{3,}')
/** Russian and international phone numbers; also the spoken-out kind (DIGITWORDS_RE) */
export const PHONE_RE = ru('(?<!\\d)(?:\\+?7|8)[\\s\\-()]*\\d{3}[\\s\\-()]*\\d{3}[\\s\\-]*\\d{2}[\\s\\-]*\\d{2}(?!\\d)|(?<!\\d)[+]\\d{1,3}[\\s\\-()]*\\d(?:[\\s\\-()]*\\d){6,12}(?!\\d)')
export const LONGNUM_RE = ru('(?<!\\d)\\d(?:[\\s\\-]?\\d){9,}(?!\\d)')
export const DIGITWORDS_RE = ru(LB + '(?:ноль|один|два|три|четыре|пять|шесть|семь|восемь|девять)' + RB + '[\\s,]+' + '(?:' + LB + '(?:ноль|один|два|три|четыре|пять|шесть|семь|восемь|девять)' + RB + '[\\s,]+){6,}', 'i')

/** a Russian surname by its ending: Иванов(-а, -у, -ым…), Петрова, Ильинская, Шевченко */
export const SURNAME_RE = ru(LB + '([А-ЯЁ][а-яё]{2,}(?:ов|ев|ёв|ин|ын|ский|цкий|ская|цкая|ова|ева|ёва|ина|ына|енко|ян|ук|юк|вич)(?:а|у|ым|ом|е|ой|ую|ого|ому|ых)?)' + RB)
/** the same shape as a whole word, for a token already split out (no edges to check) */
export const SURNAME_SHAPE = /^[А-ЯЁ][а-яё]{2,}(?:ов|ев|ёв|ин|ын|ский|цкий|ская|цкая|ова|ева|ёва|ина|ына|енко|ян|ук|юк|вич)(?:а|у|ым|ом|е|ой|ую|ого|ому|ых)?$/u
/** other surname shapes that endings alone can't cover: Шевчук, Бергман, Черных */
export const EXTRA_SURN_RE = ru('(?<=[а-яё,;]\\s)([А-ЯЁ][а-яё]{2,}(?:ко|ак|як|чук|ман|берг|штейн|ых|их))(?:а|у|ым|ом|е|ой|ую|ого|ому|ых)?' + RB)
/** towns by shape: something-град, -бург, -горск, -ово…; the plain list of big cities is CITY_RE */
export const TOPO_RE = ru('(?<=[а-яё,;]\\s)([А-ЯЁ][а-яё]{2,}(?:град|бург|поль|горск|стан|ово|ево|ёво|ино|ыно)|[А-ЯЁ][а-яё]{2,}[а-яё]ск)(?:а|е|у|ом|ой|ам|ах)?' + RB)

const CITY_STEMS = 'Москв Петербург Питер Новосибирск Екатеринбург Казан Красноярск Челябинск Самар Ростов Краснодар Омск Воронеж Перм Волгоград Саратов Тюмен Тольятти Ижевск Барнаул Ульяновск Иркутск Хабаровск Ярославл Владивосток Махачкал Томск Оренбург Кемерово Новокузнецк Рязан Астрахан Пенз Липецк Чебоксар Калининград Курск Севастопол Ставрополь Белгород Калуг Иваново Брянск Смоленск Мурманск Архангельск Вологд Сургут Нальчик Грозн Якутск Минск Алматы Астан Ташкент Баку Ереван Тбилиси Бишкек Киев Харьков Мытищ Химки Королёв Королев Балаших Долгопрудн Подольск Зеленоград Одинцов Красногорск Домодедов Люберц Новгород Петрозаводск Сыктывкар Магнитогорск Тверь Твер Кострома Череповец Выборг Гатчин Пушкин Кронштадт Дубай Стамбул Берлин Лондон Париж Тбилис'.split(/\s+/)
/** a Russian street address (address templates are Russian, the way the rulebook has them) */
export const STREET_RE = ru(LB + '(?:ул(?:иц\\p{L}+)?\\.?|пр-т|проспект\\p{L}*|пер\\.?|переул\\p{L}+|бульвар\\p{L}*|шоссе|наб\\.?|набережн\\p{L}+)\\s+(?:[А-ЯЁ][а-яё-]+|\\d+-?[а-яё]*)(?:,?\\s*(?:д(?:ома?\\.?)?\\s*)?\\d+[\\w/-]*)?')
export const HOUSE_RE = ru('(?:дом|д\\.|кв\\.|квартир[аыеу]|корп\\.|корпус)\\s*\\d+[\\w/-]*', 'i')
export const CITY_RE = ru(LB + '(?:(?:' + CITY_STEMS.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')[а-яё]{0,4}|СПб|Спб|Уф[а-яё]|Тул[а-яё]|Сочи|Нижн\\p{L}+\\s+Новгород\\p{L}*|Санкт-Петербург\\p{L}*|Ленинградск\\p{L}+\\s+област\\p{L}+|Подмосковь\\p{L}*)' + RB)

export const VUZ_RE = ru(LB + '(?:(?i:НИУ\\s+ВШЭ|ВШЭ|Вышк[аиеуой]|Высш\\p{L}+\\s+школ\\p{L}+\\s+экономики|Финансов\\p{L}+\\s+университет|Финашк\\p{L}+|Плешк\\p{L}+|Бауманк\\p{L}+)' + '|МГУ|МФТИ|Физтех|МИФИ|МГИМО|РАНХиГС|РЭУ|ИТМО|СПбГУ|СПбПУ|МГТУ|МИСиС|МАИ|РУДН|Сколтех|Сколково|МПГУ|РГГУ|РГСУ|ННГУ|УрФУ|СФУ|ДВФУ|КФУ|ТГУ|НГУ|МИРЭА|МЭИ|ГУУ' + ')' + RB)

export const EMPLOYER_RE = ru(LB + '(?:Сбербанк\\p{L}*|Сбер|Тинькофф\\p{L}*|Т-Банк\\p{L}*|Альфа-?Банк\\p{L}*|ВТБ|Газпром\\p{L}*|Ростелеком\\p{L}*|МТС|Билайн\\p{L}*|Мегафон\\p{L}*|Лукойл\\p{L}*|Роснефт\\p{L}*|Ростех\\p{L}*|Wildberries|Вайлдберриз\\p{L}*|Озон\\p{L}*|Ozon|Райффайзен\\p{L}*|Яндекс[\\s-]+(?:Практикум|Маркет|Еда|Такси|Лавк\\p{L}+|Директ|Дзен)\\p{L}*|Касперск\\p{L}+|Deloitte|PwC|KPMG|McKinsey|Procter|Unilever|Nestl[eé]|Ашан\\p{L}*|Магнит\\p{L}*|Пят[её]рочк\\p{L}+|ВкусВилл\\p{L}*|Мегамаркет\\p{L}*|Самокат\\p{L}*|Делимобил\\p{L}*|Delivery\\s+Club|Lamoda|Ламода|Ситилинк\\p{L}*|Леруа\\s+Мерлен|Икея|IKEA|Сколково)' + RB, 'i')

export const LEGAL_RE = ru(LB + '(?:ООО|ИП|АО|ПАО|ЗАО|ОАО)' + RB + '\\s+(?:«[^»\\[\\]]{1,40}»|"[^"\\[\\]]{1,40}"|[А-ЯЁA-Z][\\wА-Яа-яЁё-]*)')
export const QUOTE_RE = ru('(?:«[^»\\[\\]]{2,40}»|“[^”\\[\\]]{2,40}”)')

export const TITLE_RE = ru(LB + '(?:генеральн\\p{L}+\\s+директор\\p{L}*|коммерческ\\p{L}+\\s+директор\\p{L}*|исполнительн\\p{L}+\\s+директор\\p{L}*|финансов\\p{L}+\\s+директор\\p{L}*|директор\\p{L}*\\s+по\\s+\\p{L}+|руководител\\p{L}+\\s+(?:отдел\\p{L}*|департамент\\p{L}*|направлени\\p{L}+|управлени\\p{L}+)|начальник\\p{L}*\\s+(?:отдел\\p{L}*|управлени\\p{L}+|департамент\\p{L}*)|топ-менеджер\\p{L}*|вице-президент\\p{L}*|ректор\\p{L}*|декан\\p{L}*|заведующ\\p{L}+\\s+кафедр\\p{L}+)' + '|' + LB + '(?:CEO|CTO|COO|CMO|CFO|CPO)' + RB)

const MONTHS = 'января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря'
/** Birth dates and dates that carry a year (the rulebook also hides bare day-and-month dates; these stay visible). */
export const DATE_RES = [
  ru(LB + '\\d{1,2}(?:-?го)?' + RB + '\\s+(?:' + MONTHS + ')\\s+\\d{4}(?:\\s*(?:года|г\\.?))?', 'i'),
  ru('(?<![\\d.,:])\\d{1,2}[./]\\d{1,2}[./]\\d{2,4}(?!\\d)'),
  ru(LB + '\\d{4}-\\d{2}-\\d{2}' + RB),
  ru('(?<!\\d)(?:19[5-9]\\d|20[0-3]\\d)\\s*(?:года|году|год|г\\.р\\.|г\\.|г)(?![А-Яа-яЁё])', 'i'),
]

const NUMW = ('ноль один одна одну два две три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать ' +
  'четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать двадцать тридцать сорок пятьдесят ' +
  'шестьдесят семьдесят восемьдесят девяносто сто двести триста четыреста пятьсот шестьсот семьсот восемьсот ' +
  'девятьсот полтора полторы тысяча').split(' ')
const NUM = '(?:\\d+(?:[.,]\\d+)?|' + NUMW.join('|') + ')'
const SCALE = '(?:тысяч\\p{L}*|тыс\\.?(?![\\p{L}])|миллион\\p{L}*|млн\\.?(?![\\p{L}])|миллиард\\p{L}*|млрд\\.?(?![\\p{L}])|косар\\p{L}*)'
const CURR = '(?:рубл\\p{L}*|руб\\.?(?![\\p{L}])|долл?ар\\p{L}*|евро|копе[ей]\\p{L}*)'
const MONEYCUE = '(?:выручк\\p{L}*|бюджет\\p{L}*|цен[аыуе]\\p{L}*|стоимост\\p{L}*|зарплат\\p{L}*|доход\\p{L}*|прибыл\\p{L}*|оборот\\p{L}*|инвестиц\\p{L}*|грант\\p{L}*|чек\\p{L}*|плат[иёе]\\p{L}*|заплат\\p{L}*|стоит|стоим\\p{L}*|вложил\\p{L}*|вложен\\p{L}*|продал\\p{L}*|выручил\\p{L}*|заработал\\p{L}*|зарабатыва\\p{L}*|убыт\\p{L}*|расход\\p{L}*|затрат\\p{L}*|оклад\\p{L}*|гонорар\\p{L}*|тариф\\p{L}*|подписк\\p{L}*)'
/** money as written or spoken: 5 тысяч рублей, 100$, €50, 1.5к */
export const SUM_RES = [
  ru('(?<![\\w.])(?:' + NUM + '\\s+){1,3}(?:' + SCALE + '\\s+)?' + CURR + '(?![А-Яа-яЁё])', 'i'),
  ru('(?<![\\w.])\\d[\\d\\s]*(?:₽|\\$|€|р\\.)', 'i'),
  ru('[\\$€₽]\\s?\\d[\\d\\s.,]*'),
  ru('(?<![\\w.])\\d+(?:[.,]\\d+)?[кkКK](?![А-Яа-яЁёA-Za-z])'),
]
/** a number with a scale is money only next to a money word */
export const SUM_CUE_RE = ru('(?:' + MONEYCUE + ')(?:\\s+[^\\s\\[\\]]+){0,3}?\\s+((?:(?:' + NUM + ')\\s+){1,3}(?:' + SCALE + ')(?![А-Яа-яЁё])|\\d{1,3}(?:[\\s.]\\d{3})+(?!\\d)|\\d{5,})', 'i')

const CAPSEQ = '([А-ЯЁA-Z][\\p{L}\\d&-]*(?:\\s+[А-ЯЁA-Z][\\p{L}\\d&-]*){0,3})'
/** "I work at X", "studied at X": the X is a workplace or a university */
export const WORKPLACE_RE = ru(LB + '(?:работа\\p{L}+|стажиру\\p{L}+|устрои\\p{L}+|трудоустро\\p{L}+)' + RB + '\\s+(?:в|во|на|у|при|для)\\s+(?:(?:компани\\p{L}+|фирм\\p{L}+|агентств\\p{L}+)\\s+)?' + CAPSEQ)
export const STUDY_RE = ru(LB + '(?:уч\\p{L}+|обуча\\p{L}+|закончил\\p{L}*|окончил\\p{L}*|поступил\\p{L}*)' + RB + '\\s+(?:в|на|при)\\s+' + CAPSEQ)
export const ORGWORD_RE = ru(LB + '(?:компани\\p{L}+|фирм\\p{L}+|агентств\\p{L}+|стартап\\p{L}*|бренд\\p{L}*|сервис\\p{L}*|приложени\\p{L}+|магазин\\p{L}*|студи\\p{L}+|проект\\p{L}*|платформ\\p{L}+|заказчик\\p{L}*|клиент\\p{L}+)' + RB + '\\s+' + CAPSEQ)

/** a Latin word that starts a name: Capitalised or ALLCAPS, not inside brackets */
export const LATIN_TOKEN = ru('(?<![A-Za-z0-9_А-Яа-яЁё\\[-])(?:[A-Z][a-z][A-Za-z0-9]*|[A-Z]{6,}[A-Za-z0-9]*)(?![A-Za-z0-9_А-Яа-яЁё\\]])')

/** words that a name is adjacent to a code: check.ts looks for these leaks after masking */
export const CODE_ADJACENT_RE = (codePattern: string) => ({
  after: ru(codePattern + '\\s+([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё]{2,})'),
  before: ru('([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё]{2,})\\s+(?=' + codePattern + ')'),
})
