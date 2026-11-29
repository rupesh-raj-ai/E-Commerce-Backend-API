const app = require('./app');

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  console.log(`E-Commerce API running at http://localhost:${PORT}`);
});
