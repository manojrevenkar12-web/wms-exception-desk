// Headless Chrome for local runs and CI; --no-sandbox because CI and containers run as root.
module.exports = function (config) {
  config.set({
    frameworks: ["jasmine"],
    plugins: [require("karma-jasmine"), require("karma-chrome-launcher")],
    browsers: ["ChromeHeadlessCI"],
    customLaunchers: { ChromeHeadlessCI: { base: "ChromeHeadless", flags: ["--no-sandbox", "--disable-gpu"] } },
    reporters: ["progress"],
    singleRun: true,
    restartOnFileChange: false,
  });
};
