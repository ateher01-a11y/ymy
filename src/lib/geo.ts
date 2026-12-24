// Delivery points for landed-price estimates: major cities, ports and rail hubs.
// Coordinates are approximate (city centre); names in English and Russian, other languages use English.

export type City = { id: string; country: string; lat: number; lon: number; en: string; ru: string; port?: boolean };

const C = (id: string, country: string, lat: number, lon: number, en: string, ru: string, port = false): City => ({ id, country, lat, lon, en, ru, port });

export const CITIES: City[] = [
  C("moscow", "RU", 55.76, 37.62, "Moscow", "Москва"),
  C("spb", "RU", 59.94, 30.31, "Saint Petersburg", "Санкт-Петербург", true),
  C("kazan", "RU", 55.79, 49.12, "Kazan", "Казань"),
  C("nizhny", "RU", 56.33, 44.0, "Nizhny Novgorod", "Нижний Новгород"),
  C("samara", "RU", 53.2, 50.15, "Samara", "Самара"),
  C("yekaterinburg", "RU", 56.84, 60.6, "Yekaterinburg", "Екатеринбург"),
  C("novosibirsk", "RU", 55.03, 82.92, "Novosibirsk", "Новосибирск"),
  C("krasnoyarsk", "RU", 56.01, 92.85, "Krasnoyarsk", "Красноярск"),
  C("vladivostok", "RU", 43.12, 131.89, "Vladivostok", "Владивосток", true),
  C("rostov", "RU", 47.24, 39.71, "Rostov-on-Don", "Ростов-на-Дону", true),
  C("novorossiysk", "RU", 44.72, 37.77, "Novorossiysk", "Новороссийск", true),
  C("krasnodar", "RU", 45.04, 38.98, "Krasnodar", "Краснодар"),
  C("kaliningrad", "RU", 54.71, 20.51, "Kaliningrad", "Калининград", true),
  C("minsk", "BY", 53.9, 27.56, "Minsk", "Минск"),
  C("almaty", "KZ", 43.24, 76.89, "Almaty", "Алматы"),
  C("astana", "KZ", 51.17, 71.45, "Astana", "Астана"),
  C("kostanay", "KZ", 53.21, 63.62, "Kostanay", "Костанай"),
  C("tashkent", "UZ", 41.3, 69.24, "Tashkent", "Ташкент"),
  C("bishkek", "KG", 42.87, 74.59, "Bishkek", "Бишкек"),
  C("baku", "AZ", 40.41, 49.87, "Baku", "Баку", true),
  C("tbilisi", "GE", 41.72, 44.79, "Tbilisi", "Тбилиси"),
  C("istanbul", "TR", 41.01, 28.98, "Istanbul", "Стамбул", true),
  C("ankara", "TR", 39.93, 32.86, "Ankara", "Анкара"),
  C("izmir", "TR", 38.42, 27.14, "Izmir", "Измир", true),
  C("mersin", "TR", 36.8, 34.63, "Mersin", "Мерсин", true),
  C("iskenderun", "TR", 36.59, 36.17, "Iskenderun", "Искендерун", true),
  C("tehran", "IR", 35.69, 51.39, "Tehran", "Тегеран"),
  C("dubai", "AE", 25.2, 55.27, "Dubai", "Дубай", true),
  C("abudhabi", "AE", 24.45, 54.38, "Abu Dhabi", "Абу-Даби", true),
  C("riyadh", "SA", 24.71, 46.68, "Riyadh", "Эр-Рияд"),
  C("jeddah", "SA", 21.49, 39.19, "Jeddah", "Джидда", true),
  C("cairo", "EG", 30.04, 31.24, "Cairo", "Каир"),
  C("alexandria", "EG", 31.2, 29.92, "Alexandria", "Александрия", true),
  C("shanghai", "CN", 31.23, 121.47, "Shanghai", "Шанхай", true),
  C("ningbo", "CN", 29.87, 121.54, "Ningbo", "Нинбо", true),
  C("beijing", "CN", 39.9, 116.41, "Beijing", "Пекин"),
  C("guangzhou", "CN", 23.13, 113.26, "Guangzhou", "Гуанчжоу", true),
  C("shenzhen", "CN", 22.54, 114.06, "Shenzhen", "Шэньчжэнь", true),
  C("urumqi", "CN", 43.83, 87.62, "Urumqi", "Урумчи"),
  C("mumbai", "IN", 19.08, 72.88, "Mumbai", "Мумбаи", true),
  C("delhi", "IN", 28.61, 77.21, "New Delhi", "Нью-Дели"),
  C("chennai", "IN", 13.08, 80.27, "Chennai", "Ченнаи", true),
  C("surat", "IN", 21.17, 72.83, "Surat", "Сурат", true),
  C("tokyo", "JP", 35.68, 139.69, "Tokyo", "Токио", true),
  C("busan", "KR", 35.18, 129.08, "Busan", "Пусан", true),
  C("seoul", "KR", 37.57, 126.98, "Seoul", "Сеул"),
  C("hcmc", "VN", 10.82, 106.63, "Ho Chi Minh City", "Хошимин", true),
  C("bangkok", "TH", 13.76, 100.5, "Bangkok", "Бангкок", true),
  C("singapore", "SG", 1.35, 103.82, "Singapore", "Сингапур", true),
  C("kualalumpur", "MY", 3.14, 101.69, "Kuala Lumpur", "Куала-Лумпур"),
  C("jakarta", "ID", -6.21, 106.85, "Jakarta", "Джакарта", true),
  C("hamburg", "DE", 53.55, 9.99, "Hamburg", "Гамбург", true),
  C("berlin", "DE", 52.52, 13.4, "Berlin", "Берлин"),
  C("munich", "DE", 48.14, 11.58, "Munich", "Мюнхен"),
  C("rotterdam", "NL", 51.92, 4.48, "Rotterdam", "Роттердам", true),
  C("antwerp", "BE", 51.22, 4.4, "Antwerp", "Антверпен", true),
  C("paris", "FR", 48.86, 2.35, "Paris", "Париж"),
  C("marseille", "FR", 43.3, 5.37, "Marseille", "Марсель", true),
  C("milan", "IT", 45.46, 9.19, "Milan", "Милан"),
  C("genoa", "IT", 44.41, 8.93, "Genoa", "Генуя", true),
  C("madrid", "ES", 40.42, -3.7, "Madrid", "Мадрид"),
  C("valencia", "ES", 39.47, -0.38, "Valencia", "Валенсия", true),
  C("warsaw", "PL", 52.23, 21.01, "Warsaw", "Варшава"),
  C("helsinki", "FI", 60.17, 24.94, "Helsinki", "Хельсинки", true),
  C("london", "GB", 51.51, -0.13, "London", "Лондон", true),
  C("newyork", "US", 40.71, -74.01, "New York", "Нью-Йорк", true),
  C("houston", "US", 29.76, -95.37, "Houston", "Хьюстон", true),
  C("losangeles", "US", 34.05, -118.24, "Los Angeles", "Лос-Анджелес", true),
  C("mexicocity", "MX", 19.43, -99.13, "Mexico City", "Мехико"),
  C("santos", "BR", -23.96, -46.33, "Santos", "Сантус", true),
  C("saopaulo", "BR", -23.55, -46.63, "São Paulo", "Сан-Паулу"),
  C("lagos", "NG", 6.52, 3.38, "Lagos", "Лагос", true),
  C("durban", "ZA", -29.86, 31.02, "Durban", "Дурбан", true),
  C("johannesburg", "ZA", -26.2, 28.05, "Johannesburg", "Йоханнесбург"),
  C("sydney", "AU", -33.87, 151.21, "Sydney", "Сидней", true),
  // Russia: more cities and receiving ports
  C("ustluga", "RU", 59.68, 28.4, "Ust-Luga", "Усть-Луга", true),
  C("murmansk", "RU", 68.97, 33.08, "Murmansk", "Мурманск", true),
  C("arkhangelsk", "RU", 64.54, 40.54, "Arkhangelsk", "Архангельск", true),
  C("taganrog", "RU", 47.22, 38.9, "Taganrog", "Таганрог", true),
  C("astrakhan", "RU", 46.35, 48.04, "Astrakhan", "Астрахань", true),
  C("makhachkala", "RU", 42.98, 47.5, "Makhachkala", "Махачкала", true),
  C("nakhodka", "RU", 42.82, 132.87, "Nakhodka", "Находка", true),
  C("vostochny", "RU", 42.74, 133.05, "Vostochny port", "Порт Восточный", true),
  C("chelyabinsk", "RU", 55.16, 61.4, "Chelyabinsk", "Челябинск"),
  C("omsk", "RU", 54.99, 73.37, "Omsk", "Омск"),
  C("perm", "RU", 58.01, 56.23, "Perm", "Пермь"),
  C("ufa", "RU", 54.74, 55.97, "Ufa", "Уфа"),
  C("volgograd", "RU", 48.71, 44.51, "Volgograd", "Волгоград"),
  C("voronezh", "RU", 51.66, 39.2, "Voronezh", "Воронеж"),
  C("irkutsk", "RU", 52.29, 104.28, "Irkutsk", "Иркутск"),
  C("khabarovsk", "RU", 48.48, 135.08, "Khabarovsk", "Хабаровск"),
  C("tyumen", "RU", 57.15, 65.53, "Tyumen", "Тюмень"),
  C("zabaikalsk", "RU", 49.64, 117.33, "Zabaikalsk (rail border)", "Забайкальск (ж/д погранпереход)"),
  // CIS and Caucasus
  C("brest", "BY", 52.1, 23.7, "Brest (rail border)", "Брест (ж/д погранпереход)"),
  C("aktau", "KZ", 43.65, 51.17, "Aktau", "Актау", true),
  C("dostyk", "KZ", 45.25, 82.48, "Dostyk (rail border)", "Достык (ж/д погранпереход)"),
  C("khorgos", "KZ", 44.21, 80.41, "Khorgos dry port", "Хоргос (сухой порт)"),
  C("samarkand", "UZ", 39.65, 66.96, "Samarkand", "Самарканд"),
  C("poti", "GE", 42.15, 41.67, "Poti", "Поти", true),
  C("batumi", "GE", 41.64, 41.64, "Batumi", "Батуми", true),
  C("yerevan", "AM", 40.18, 44.51, "Yerevan", "Ереван"),
  C("dushanbe", "TJ", 38.56, 68.79, "Dushanbe", "Душанбе"),
  C("ashgabat", "TM", 37.95, 58.38, "Ashgabat", "Ашхабад"),
  C("turkmenbashi", "TM", 40.02, 52.97, "Turkmenbashi", "Туркменбаши", true),
  C("ulaanbaatar", "MN", 47.89, 106.91, "Ulaanbaatar", "Улан-Батор"),
  // Middle East, Africa
  C("bandarabbas", "IR", 27.18, 56.27, "Bandar Abbas", "Бендер-Аббас", true),
  C("jebelali", "AE", 25.01, 55.06, "Jebel Ali", "Джебель-Али", true),
  C("dammam", "SA", 26.43, 50.1, "Dammam", "Даммам", true),
  C("doha", "QA", 25.29, 51.53, "Doha", "Доха", true),
  C("kuwait", "KW", 29.38, 47.99, "Kuwait City", "Эль-Кувейт", true),
  C("sohar", "OM", 24.36, 56.75, "Sohar", "Сохар", true),
  C("haifa", "IL", 32.79, 34.99, "Haifa", "Хайфа", true),
  C("portsaid", "EG", 31.26, 32.3, "Port Said", "Порт-Саид", true),
  C("casablanca", "MA", 33.57, -7.59, "Casablanca", "Касабланка", true),
  C("tangier", "MA", 35.89, -5.5, "Tanger Med", "Танжер-Мед", true),
  C("mombasa", "KE", -4.04, 39.67, "Mombasa", "Момбаса", true),
  C("djibouti", "DJ", 11.59, 43.15, "Djibouti", "Джибути", true),
  C("tema", "GH", 5.67, 0.0, "Tema", "Тема", true),
  C("luanda", "AO", -8.84, 13.23, "Luanda", "Луанда", true),
  C("algiers", "DZ", 36.75, 3.06, "Algiers", "Алжир", true),
  // Asia-Pacific
  C("tianjin", "CN", 39.0, 117.72, "Tianjin", "Тяньцзинь", true),
  C("qingdao", "CN", 36.07, 120.38, "Qingdao", "Циндао", true),
  C("dalian", "CN", 38.91, 121.6, "Dalian", "Далянь", true),
  C("xiamen", "CN", 24.48, 118.09, "Xiamen", "Сямынь", true),
  C("chengdu", "CN", 30.57, 104.07, "Chengdu", "Чэнду"),
  C("xian", "CN", 34.34, 108.94, "Xi'an", "Сиань"),
  C("hongkong", "HK", 22.32, 114.17, "Hong Kong", "Гонконг", true),
  C("kaohsiung", "TW", 22.62, 120.31, "Kaohsiung", "Гаосюн", true),
  C("yokohama", "JP", 35.44, 139.64, "Yokohama", "Иокогама", true),
  C("osaka", "JP", 34.69, 135.5, "Osaka", "Осака", true),
  C("incheon", "KR", 37.46, 126.71, "Incheon", "Инчхон", true),
  C("haiphong", "VN", 20.86, 106.68, "Haiphong", "Хайфон", true),
  C("laemchabang", "TH", 13.08, 100.88, "Laem Chabang", "Лаем-Чабанг", true),
  C("portklang", "MY", 3.0, 101.39, "Port Klang", "Порт-Кланг", true),
  C("surabaya", "ID", -7.25, 112.75, "Surabaya", "Сурабая", true),
  C("manila", "PH", 14.6, 120.98, "Manila", "Манила", true),
  C("nhavasheva", "IN", 18.95, 72.95, "Nhava Sheva", "Нава-Шева", true),
  C("mundra", "IN", 22.84, 69.72, "Mundra", "Мундра", true),
  C("kolkata", "IN", 22.57, 88.36, "Kolkata", "Калькутта", true),
  C("karachi", "PK", 24.86, 67.0, "Karachi", "Карачи", true),
  C("chittagong", "BD", 22.36, 91.78, "Chittagong", "Читтагонг", true),
  C("colombo", "LK", 6.93, 79.85, "Colombo", "Коломбо", true),
  C("melbourne", "AU", -37.81, 144.96, "Melbourne", "Мельбурн", true),
  C("auckland", "NZ", -36.85, 174.76, "Auckland", "Окленд", true),
  // Europe
  C("dublin", "IE", 53.35, -6.26, "Dublin", "Дублин", true),
  C("zurich", "CH", 47.38, 8.54, "Zurich", "Цюрих"),
  C("oslo", "NO", 59.91, 10.75, "Oslo", "Осло", true),
  C("copenhagen", "DK", 55.68, 12.57, "Copenhagen", "Копенгаген", true),
  C("gothenburg", "SE", 57.71, 11.97, "Gothenburg", "Гётеборг", true),
  C("prague", "CZ", 50.08, 14.44, "Prague", "Прага"),
  C("vienna", "AT", 48.21, 16.37, "Vienna", "Вена"),
  C("budapest", "HU", 47.5, 19.04, "Budapest", "Будапешт"),
  C("gdansk", "PL", 54.35, 18.65, "Gdańsk", "Гданьск", true),
  C("riga", "LV", 56.95, 24.11, "Riga", "Рига", true),
  C("klaipeda", "LT", 55.71, 21.13, "Klaipėda", "Клайпеда", true),
  C("tallinn", "EE", 59.44, 24.75, "Tallinn", "Таллин", true),
  C("bremerhaven", "DE", 53.54, 8.58, "Bremerhaven", "Бремерхафен", true),
  C("duisburg", "DE", 51.43, 6.76, "Duisburg (rail hub)", "Дуйсбург (ж/д хаб)"),
  C("lehavre", "FR", 49.49, 0.11, "Le Havre", "Гавр", true),
  C("barcelona", "ES", 41.39, 2.17, "Barcelona", "Барселона", true),
  C("algeciras", "ES", 36.13, -5.45, "Algeciras", "Альхесирас", true),
  C("lisbon", "PT", 38.72, -9.14, "Lisbon", "Лиссабон", true),
  C("trieste", "IT", 45.65, 13.78, "Trieste", "Триест", true),
  C("piraeus", "GR", 37.94, 23.65, "Piraeus", "Пирей", true),
  C("constanta", "RO", 44.17, 28.64, "Constanța", "Констанца", true),
  C("varna", "BG", 43.21, 27.91, "Varna", "Варна", true),
  C("belgrade", "RS", 44.79, 20.45, "Belgrade", "Белград"),
  C("felixstowe", "GB", 51.96, 1.35, "Felixstowe", "Феликстоу", true),
  C("odesa", "UA", 46.48, 30.72, "Odesa", "Одесса", true),
  // Americas
  C("savannah", "US", 32.08, -81.09, "Savannah", "Саванна", true),
  C("chicago", "US", 41.88, -87.63, "Chicago", "Чикаго"),
  C("toronto", "CA", 43.65, -79.38, "Toronto", "Торонто"),
  C("vancouver", "CA", 49.28, -123.12, "Vancouver", "Ванкувер", true),
  C("manzanillo", "MX", 19.05, -104.32, "Manzanillo", "Мансанильо", true),
  C("veracruz", "MX", 19.17, -96.13, "Veracruz", "Веракрус", true),
  C("panama", "PA", 8.98, -79.52, "Panama (Balboa)", "Панама (Бальбоа)", true),
  C("cartagena", "CO", 10.39, -75.48, "Cartagena", "Картахена", true),
  C("callao", "PE", -12.05, -77.15, "Callao", "Кальяо", true),
  C("valparaiso", "CL", -33.05, -71.62, "Valparaíso", "Вальпараисо", true),
  C("buenosaires", "AR", -34.6, -58.38, "Buenos Aires", "Буэнос-Айрес", true),
  C("montevideo", "UY", -34.9, -56.16, "Montevideo", "Монтевидео", true),
  C("paranagua", "BR", -25.52, -48.51, "Paranaguá", "Паранагуа", true),
];

const BY_ID = new Map(CITIES.map((c) => [c.id, c]));
export const cityById = (id: string | undefined | null) => (id ? BY_ID.get(id) ?? null : null);
export const cityName = (c: City, lang: string) => (lang === "ru" ? c.ru : c.en);

/** The city a company or product ships from: its own city if known, otherwise the country's first hub. */
export function originCity(country: string, city?: string | null): City | null {
  const n = city?.trim().toLowerCase();
  if (n) {
    const hit = CITIES.find((c) => c.country === country && (c.en.toLowerCase() === n || c.ru.toLowerCase() === n || c.id === n));
    if (hit) return hit;
  }
  return CITIES.find((c) => c.country === country) ?? null;
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Countries joined by the Eurasian rail and road network (no sea leg needed between them). */
export const LAND_NETWORK = new Set(["RU", "BY", "KZ", "UZ", "KG", "CN", "MN", "AZ", "GE", "AM", "TR", "IR", "FI", "EE", "LV", "LT", "PL", "DE", "NL", "BE", "FR", "IT", "ES", "AT", "CZ", "SK", "HU", "RO", "BG", "RS", "GR", "UA", "TJ", "TM", "CH", "PT", "DK", "SE", "NO", "LU"]);

/** Two places joined by land (same country, or both on the Eurasian road and rail network). */
export const landLinked = (a: City, b: City) => a.country === b.country || (LAND_NETWORK.has(a.country) && LAND_NETWORK.has(b.country));

/** Ports to load or unload: the country's own ports nearest to the city, else the nearest reachable by land. */
export function portsNear(city: City, n = 2) {
  const own = CITIES.filter((p) => p.port && p.country === city.country);
  const pool = own.length ? own : CITIES.filter((p) => p.port && landLinked(p, city) && distanceKm(p, city) < 3500);
  return [...pool].sort((a, b) => distanceKm(a, city) - distanceKm(b, city)).slice(0, n);
}
