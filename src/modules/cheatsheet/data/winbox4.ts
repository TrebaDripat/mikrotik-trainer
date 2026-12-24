import type { WinboxRow } from './types'

/** Та же программа, новое окно: WinBox 3 -> WinBox 4. Версия RouterOS тут ни при чём. */
export const WINBOX_ROWS: WinboxRow[] = [
  { id: 'add', task: 'Добавить запись', v3: 'синий плюс', v4: 'кнопка `New`', words: 'создать новая' },
  {
    id: 'toolbar',
    task: 'Остальные кнопки над списком',
    v3: 'значки: красный минус, синяя галочка, красный крестик, жёлтый листок, воронка',
    v4: 'словами: `Remove`, `Enable`, `Disable`, `Comment`, `Filter`',
    words: 'удалить включить выключить комментарий фильтр',
  },
  { id: 'window-actions', task: '`DHCP Setup`, `Make Static`, `Torch`', v3: 'над списком, рядом со значками', v4: 'в полосе справа от списка', words: 'мастер закрепить адрес' },
  { id: 'ok', task: '`OK`, `Cancel`, `Apply`', v3: 'столбиком справа', v4: 'внизу окна', words: 'сохранить применить' },
  { id: 'dialog-tabs', task: 'Вкладки в окне записи', v3: 'каждая показывает свои поля', v4: 'все поля на одной длинной странице, вкладка прокручивает к нужному месту', words: 'диалог general action' },
  { id: 'closed-field', task: 'Открыть пустое поле', v3: 'щелчок по серому полю или стрелке рядом', v4: 'кнопка с плюсом у поля', words: 'закрытое' },
  { id: 'safe-mode', task: '`Safe Mode`', v3: 'кнопка вверху слева, рядом с `Undo` и `Redo`', v4: 'переключатель вверху справа', words: 'безопасный режим' },
  { id: 'neighbors', task: 'Найти роутер, если нет IP', v3: 'вкладка `Neighbors`, щёлкни по `MAC Address`', v4: 'так же', words: 'соседи мак адрес вход' },
  { id: 'saved', task: 'Сохранённые роутеры', v3: 'вкладка `Managed`', v4: 'вкладка `Saved`', words: 'вход список' },
  { id: 'password', task: 'Запомнить пароль', v3: 'галочка `Keep Password`', v4: 'галочка `Remember password`', words: 'вход' },
  { id: 'session', task: 'Запомнить, какие окна открыты', v3: '`Session`', v4: '`Workspace`', words: 'сессия раскладка' },
  { id: 'menu-search', task: 'Поиск по меню', v3: 'нет', v4: 'поле вверху, клавиши `Alt+F`', words: 'найти пункт' },
  { id: 'remove', task: 'Удаление записи', v3: 'сразу', v4: 'сначала спросит, начиная с 4.4', words: 'подтверждение' },
  { id: 'theme', task: 'Тёмная тема', v3: 'нет', v4: '`Settings`, список `Theme`, вариант `Dark`', words: 'оформление' },
  { id: 'new-window', task: 'Ещё одно окно WinBox', v3: '`New WinBox` в левом меню', v4: '`Create new session` вверху справа', words: 'второй роутер' },
  { id: 'systems', task: 'На чём работает', v3: 'Windows', v4: 'Windows, macOS и Linux', words: 'мак линукс' },
]
