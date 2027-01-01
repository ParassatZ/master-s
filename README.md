# Dombra Master

Платформа для домбристов: библиотека нот, видеоуроки, тюнер и подбор кюев по силам. Сложность кюя система рассчитывает сама, прямо по скану нот, и объясняет, из чего она складывается.

![Страница кюя](https://raw.githubusercontent.com/ParassatZ/master-s/screens/03-piece.png)

## Открыть сейчас, без установки

[![Открыть в GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/ParassatZ/master-s)

Нажмите кнопку и дождитесь сборки, первый раз она занимает несколько минут. Затем откройте вкладку **Ports** и адрес порта 3000. Ход сборки виден по команде `docker compose logs -f`.

## Запуск на своём компьютере

Нужен [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```
git clone https://github.com/ParassatZ/master-s
cd master-s
docker compose up --build
```

Сайт откроется на http://localhost:3000. Таблицы и начальная библиотека создаются сами. Остановить: `docker compose down`. Стереть все данные: `docker compose down -v`.

Администратор создаётся при первом запуске, если задать переменные `ADMIN_EMAIL` и `ADMIN_PASSWORD` (см. `.env.example`).

## Пакет нот из телеграм-канала

В репозитории лежат девять нот из исходной версии. Ноты канала вынесены в отдельный архив: многие страницы — сканы современных книг, и публиковать их в открытом репозитории без согласия издателей рискованно.

Чтобы добавить пакет, распакуйте архив в папку `library` (должен появиться файл `library/channel/catalog.json`) и снова выполните `docker compose up --build`. Повторный запуск ничего не дублирует.

## Запуск на сервере

Подойдёт Ubuntu с Docker, 2 ГБ памяти и домен, направленный на адрес сервера.

```
git clone https://github.com/ParassatZ/master-s && cd master-s
cp .env.example .env      # впишите домен, пароль базы и JWT_SECRET
docker compose --profile web up --build -d
```

Caddy сам получит сертификат HTTPS. Если памяти всего 1 ГБ, перед сборкой добавьте файл подкачки:

```
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
```

Обновление: `git pull && docker compose --profile web up --build -d`. Копия базы: `docker compose exec postgres pg_dump -U dombyra dombyra > backup.sql`.

## Устройство

| Папка | Содержимое |
|---|---|
| `frontend` | сайт: Next.js, React, TypeScript |
| `backend` | API: Express, PostgreSQL; модель сложности в `services/difficulty` |
| `research` | распознавание нот, эксперименты и их результаты |
| `library` | начальная библиотека |
| `e2e` | проверка сайта в браузере |

Тесты: `cd backend && npm install && npm test`. Проверки API запускаются, если задать `TEST_DATABASE_URL` с адресом пустой базы.

## Исследование

Из скана извлекаются ноты (`omr.py`), по ним вычисляется аппликатура для двух струн, затем пять групп признаков и индекс от 0 до 10.

| Проверка | Кюев | ρ Спирмена |
|---|---:|---:|
| Класс по программе ДМШ, кюи вне обучения | 66 | 0,54 |
| Порядок пьес в учебнике 1983 года | 19 | 0,54 |
| Порядок пьес в учебнике 1992 года | 17 | 0,71 |
| Вторая программа ДМШ | 17 | −0,07 |

Что важно знать: одна только длина кюя предсказывает класс лучше индекса (ρ = 0,67), со второй программой согласия нет, а форшлаги, паузы и повторения распознаватель не читает. Все числа лежат в `research/results.json`.

Повторить расчёты: поместите сканы в `research/data/channel`, затем выполните по порядку `tg_catalog.py`, `run_pages.py`, `build.py`, `calibrate.py`, `experiments.py`. Сканы книг в репозиторий не входят. Точность распознавания измеряется на данных проекта [mula](https://github.com/Azamaperdeev05/mula): `bench.py data/mula`.
