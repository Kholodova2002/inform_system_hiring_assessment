// Загрузчик данных VitePress: при запуске и при каждом изменении CSV в папке data
// перечитывает выгрузки и пересчитывает модель. На страницу уходят только сводные данные.
import { buildModel } from './.vitepress/lib/model.js'

export default {
  watch: ['./data/**/*.csv'],
  load(files) {
    return buildModel(files)
  }
}
