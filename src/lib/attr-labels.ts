/**
 * Labels of product characteristics in Russian and English. Demo and supplier data hold a single label per
 * characteristic in one of the two languages; the product page shows the Russian label on Russian pages and the
 * English one elsewhere. Unknown labels are shown as stored.
 */
const PAIRS: [string, string][] = [
  ["GOST equivalent", "Аналог по ГОСТ"],
  ["Grade / thickness", "Марка / толщина"],
  ["Diameter", "Диаметр"],
  ["Grade / diameter", "Марка / диаметр"],
  ["Grade / coating", "Марка / покрытие"],
  ["Grade", "Марка"],
  ["Grade / finish", "Марка / поверхность"],
  ["Size / grade", "Размер / марка"],
  ["Profile", "Профиль"],
  ["Form", "Форма"],
  ["Nitrogen", "Азот"],
  ["Purity", "Чистота"],
  ["Bagging", "Фасовка"],
  ["Max turning Ø", "Макс. Ø обработки"],
  ["Table", "Стол"],
  ["Operating weight", "Масса"],
  ["Power", "Мощность"],
  ["Flow", "Подача"],
  ["Capacity", "Производительность"],
  ["Capacity", "Грузоподъёмность"],
  ["Type", "Тип"],
  ["Rating", "Мощность"],
  ["Class", "Класс"],
  ["Size", "Размер"],
  ["Thickness", "Толщина"],
  ["Density", "Плотность"],
  ["Finish", "Обработка"],
  ["Size / grade", "Формат / сорт"],
  ["Section", "Сечение"],
  ["Colour", "Цвет"],
  ["Sulphur", "Сера"],
  ["Mix", "Смесь"],
  ["Calorific value", "Калорийность"],
  ["Delivery", "Поставка"],
  ["Group", "Группа"],
  ["Grade", "Класс"],
  ["Protein", "Протеин"],
  ["Test weight", "Натура"],
  ["Moisture", "Влажность"],
  ["Packing", "Фасовка"],
  ["Grade", "Сорт"],
  ["Variety", "Сорт"],
  ["Cut", "Разделка"],
  ["Grade", "Калибр"],
  ["Calibre", "Калибр"],
  ["Cut", "Отруб"],
  ["Count", "Номер"],
  ["Weight", "Плотность"],
  ["Fabric", "Ткань"],
  ["Staple", "Штапель"],
  ["Fabric", "Полотно"],
  ["Application", "Применение"],
  ["Capacity", "Ёмкость"],
  ["Series", "Серия"],
];

const toRu = new Map<string, string>();
const toEn = new Map<string, string>();
for (const [en, ru] of PAIRS) {
  if (!toRu.has(en)) toRu.set(en, ru);
  if (!toEn.has(ru)) toEn.set(ru, en);
}

export function attrLabel(key: string, lang: string): string {
  return lang === "ru" ? (toRu.get(key) ?? key) : (toEn.get(key) ?? key);
}
