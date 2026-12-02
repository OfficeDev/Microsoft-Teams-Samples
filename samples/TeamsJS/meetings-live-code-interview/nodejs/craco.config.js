// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT License.

const NodePolyfillPlugin = require("node-polyfill-webpack-plugin");
const webpack = require("webpack");

module.exports = {
  webpack: {
    plugins: {
      add: [
        new NodePolyfillPlugin(),
        new webpack.ProvidePlugin({ process: require.resolve("process/browser.js") }),
      ],
    },
  },
};
