const rows = {
  English: [
    ['What does correlation measure?','The strength and direction of a linear relationship','The sample size','The price level','The median'],
    ['Which variable is predicted in a regression model?','The independent variable','The dependent variable','The sample size','The confidence level'],
    ['What is a residual in linear regression?','The average of all observations','The regression slope','The difference between an observed and predicted value','The number of predictors'],
    ['Which correlation indicates the strongest linear relationship?','0.1','0.3','0.6','−0.9'],
    ['Does correlation alone demonstrate causation?','Always','Only for positive correlations','No','Only with a large sample'],
  ],
  Uzbek: [
    ['Korrelyatsiya nimani o‘lchaydi?','Chiziqli bog‘lanishning kuchi va yo‘nalishini','Tanlanma hajmini','Narxlar darajasini','Medianani'],
    ['Regressiya modelida qaysi o‘zgaruvchi bashorat qilinadi?','Mustaqil o‘zgaruvchi','Bog‘liq o‘zgaruvchi','Tanlanma hajmi','Ishonchlilik darajasi'],
    ['Chiziqli regressiyada qoldiq nima?','Barcha kuzatuvlarning o‘rtachasi','Regressiya koeffitsiyenti','Kuzatilgan va bashorat qilingan qiymatlar farqi','Omillar soni'],
    ['Qaysi korrelyatsiya eng kuchli chiziqli bog‘lanishni bildiradi?','0,1','0,3','0,6','−0,9'],
    ['Faqat korrelyatsiyaning o‘zi sababiy bog‘lanishni isbotlaydimi?','Har doim','Faqat musbat korrelyatsiyada','Yo‘q','Faqat katta tanlanmada'],
  ],
  Russian: [
    ['Что измеряет корреляция?','Силу и направление линейной связи','Размер выборки','Уровень цен','Медиану'],
    ['Какая переменная прогнозируется в регрессионной модели?','Независимая переменная','Зависимая переменная','Размер выборки','Уровень доверия'],
    ['Что такое остаток в линейной регрессии?','Среднее всех наблюдений','Коэффициент регрессии','Разность между наблюдаемым и прогнозируемым значением','Число факторов'],
    ['Какая корреляция указывает на самую сильную линейную связь?','0,1','0,3','0,6','−0,9'],
    ['Доказывает ли одна лишь корреляция причинно-следственную связь?','Всегда','Только при положительной корреляции','Нет','Только при большой выборке'],
  ],
};
export function sampleQuestionSet(language = 'English', count = 5) {
  const chosen = rows[language] ? language : 'English';
  const titles={English:'Econometrics · Sample question set',Uzbek:'Ekonometrika · Namuna savollar',Russian:'Эконометрика · Примеры вопросов'};
  const descriptions={English:'Demo questions for reviewing the question builder.',Uzbek:'Savol yaratish oynasini sinash uchun namuna savollar.',Russian:'Примеры для знакомства с конструктором вопросов.'};
  return { title:titles[chosen], description:descriptions[chosen], questions:rows[chosen].slice(0,count).map(([text,...options],i)=>({text,options,correctIndex:[0,1,2,3,2][i]})), isPreview:true };
}
