const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();
const db = getFirestore();

exports.submitQuiz = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'يجب تسجيل الدخول أولاً.');
  const uid = request.auth.uid;
  const { quizId, answers } = request.data || {};
  if (typeof quizId !== 'string' || !Array.isArray(answers) || answers.length > 50) {
    throw new HttpsError('invalid-argument', 'بيانات الاختبار غير صحيحة.');
  }

  const profileSnap = await db.collection('profiles').doc(uid).get();
  if (!profileSnap.exists || profileSnap.data().role !== 'student') {
    throw new HttpsError('permission-denied', 'هذا الإجراء متاح للطلاب فقط.');
  }

  const quizSnap = await db.collection('quizzes').doc(quizId).get();
  if (!quizSnap.exists) throw new HttpsError('not-found', 'الاختبار غير موجود.');
  const quiz = quizSnap.data();
  const keySnap = await db.collection('quizKeys').doc(quizId).get();
  if (!keySnap.exists) throw new HttpsError('failed-precondition', 'مفتاح إجابة الاختبار غير متاح.');
  const key = keySnap.data();
  if (key.teacherId !== quiz.teacherId) throw new HttpsError('permission-denied', 'بيانات الاختبار غير متطابقة.');
  const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
  const correctAnswers = Array.isArray(key.answers) ? key.answers : [];
  if (!questions.length || questions.length !== correctAnswers.length || answers.length !== questions.length) {
    throw new HttpsError('invalid-argument', 'عدد الإجابات لا يطابق عدد الأسئلة.');
  }

  let correct = 0;
  answers.forEach((answer, index) => {
    const submitted = String(answer ?? '').trim().toLocaleLowerCase('ar');
    const expected = String(correctAnswers[index] ?? '').trim().toLocaleLowerCase('ar');
    if (submitted === expected) correct++;
  });
  const score = Math.round((correct / questions.length) * 100);
  await db.collection('results').add({
    studentId: uid,
    teacherId: quiz.teacherId,
    quizId,
    quizTitle: quiz.title || 'اختبار',
    score,
    correct,
    total: questions.length,
    createdAt: FieldValue.serverTimestamp()
  });
  return { score, correct, total: questions.length };
});
