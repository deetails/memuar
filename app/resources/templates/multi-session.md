---
id: multi-session
builtin: true
default: false
multi_session: true
title:
  ru: Длинная запись из нескольких встреч
  en: Long recording of several meetings
description:
  ru: Одна запись, внутри которой подряд идут несколько разных разговоров. Сначала границы частей, затем отдельный отчёт по каждой.
  en: One recording that contains several conversations in a row. First find the boundaries, then write a separate report for each part.
match:
  ru: [несколько встреч, день встреч, слоты, office hours, приёмные часы]
  en: [several meetings, back to back, office hours, multiple sessions, slots]
match_note:
  ru: Правило выбора лучше не делать широким: шаблон обычно включают вручную, когда запись заведомо склеена из нескольких разговоров.
  en: Keep auto-match narrow; this template is usually applied manually when the recording is known to contain several conversations.
sections:
  ru: [Границы частей, Отчёт по части, Итог записи]
  en: [Part boundaries, Per-part report, Recording recap]
---

# ru

Это одна непрерывная запись, внутри которой подряд идут несколько отдельных разговоров с разными людьми или по разным темам. Не смешивай разговоры.

Сначала найди только границы частей. Затем напиши отдельный отчёт по каждой части. Если инструкция ниже просит общий итог — добавь его в конце.

Как искать границы:
- Явные маркеры: прощание и новое приветствие, «до свидания», «всего доброго», «добрый день», переход к другому человеку или проекту.
- Косвенные признаки: новые имена, резкая смена темы, длинная пауза.
- Граница неясна — всё равно раздели, но пометь: «⚠️ граница предположительна (время …)».
- Два разговора слились — раздели по моменту, когда сменился предмет разговора, и пометь.
- Часть не состоялась, человек не пришёл или ушёл до своего слота — короткий отчёт с пометкой «встреча не состоялась» / «ушёл до своего слота». Ничего не восстанавливай по догадке.

Правила:
- Не придумывай цифры, имена, факты и договорённости.
- Не переноси информацию из одной части в другую.
- Не прозвучало в этой части — напиши «не обсуждалось».
- Ключевые цифры, даты и формулировки договорённостей — дословной цитатой.
- Ошибки распознавания восстанавливай по смыслу; совсем непонятное помечай [неразборчиво].
- Имя ставь, только если оно прозвучало, есть в списке участников шаблона или устойчиво следует из обращения. Иначе «участник (не установлено)». Метки распознавания голоса — подсказка, не доказательство.
- Язык — русский. Без вступления и общих рассуждений.

Формат прохода 1:
**Границы частей:** список «Часть N — с … по … — [кто / о чём, если ясно]». Сомнительные границы пометь.

Формат прохода 2, для каждой части отдельно:
**Часть N — [кто / тема]**
**Время:** с … по …
**Участники:** …
**Кратко:** 2–4 предложения.
**Темы.**
**Решения.**
**Договорённости:** кто — что — срок.

В конце, после всех частей:
**Итог записи**
- Частей состоялось: N из M (M — если число частей было известно заранее; иначе просто N).
- Сквозные темы, которые повторялись в нескольких частях, — лучше ссылкой на части, без повторного пересказа.
- Открытые вопросы, которые так и не закрыли.

# en

This is one continuous recording that contains several separate conversations in a row, with different people or different topics. Do not mix the conversations.

First find only the part boundaries. Then write a separate report for each part. If the instructions below ask for a recap, add it at the end.

How to find boundaries:
- Clear markers: a goodbye followed by a new hello, phrases like "bye", "take care", "good afternoon", or a switch to another person or project.
- Indirect signals: new names, a sharp topic change, a long pause.
- If a boundary is unclear, still split, but mark it: "⚠️ boundary is uncertain (time …)".
- If two conversations ran together, split at the moment the subject changed, and mark it.
- If a part did not happen, someone did not join, or they left before their slot, write a short report marked "meeting did not take place" / "left before their slot". Do not reconstruct anything from guesswork.

Rules:
- Do not invent numbers, names, facts, or commitments.
- Do not carry information from one part into another.
- If something was not said in that part, write "not discussed".
- Quote key figures, dates, and the wording of commitments verbatim.
- Repair obvious transcription errors from context; mark anything unclear as [inaudible].
- Use a name only if it was spoken, is in the template participant list, or clearly follows from how the person was addressed. Otherwise write "participant (not identified)". Voice-recognition labels are a hint, not proof.
- Write in English. No preamble and no general commentary.

Pass 1 format:
**Part boundaries:** a list "Part N — from … to … — [who / what, if clear]". Mark uncertain boundaries.

Pass 2 format, for each part separately:
**Part N — [who / topic]**
**Time:** from … to …
**Participants:** …
**Summary:** 2–4 sentences.
**Topics.**
**Decisions.**
**Action items:** who — what — due date.

After all parts:
**Recording recap**
- Parts that took place: N of M (use M if the expected number was known in advance; otherwise just N).
- Themes that recurred across several parts — prefer a pointer to those parts over a retelling.
- Open questions that were never closed.
