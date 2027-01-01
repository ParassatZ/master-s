'use strict'
/** Обёртка маршрута: ошибка промиса уходит в общий обработчик */
module.exports = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
