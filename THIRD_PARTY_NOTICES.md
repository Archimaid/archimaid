# Third-party notices

Archimaid's own code is licensed under the [MIT License](LICENSE). Its browser bundle also includes the components below, which retain their respective licences. Mermaid is an external peer dependency and is distributed separately by the host.

## Chevrotain

The parser includes `chevrotain`, `@chevrotain/gast`, `@chevrotain/regexp-to-ast` and `@chevrotain/utils`, version 13.2.0, under the Apache License 2.0. The complete licence is included in [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt). The upstream packages contain no separate NOTICE file.

Source: [Chevrotain repository at the published source revision](https://github.com/Chevrotain/chevrotain/tree/221fff76526021a3abba1068130f5e8a343fbaaf). The parser code is bundled and minified for distribution; the original project and its contributors retain their rights.

## ELK / elkjs

The lazy-loaded graph-layout chunk includes `elkjs` 0.12.1. This component is distributed under the Eclipse Public License 2.0 (EPL-2.0). Its upstream licence expression also permits GPL-3.0-or-later as a secondary licence under the conditions stated in the upstream notices. The complete upstream licence is included in [licenses/EPL-2.0.md](licenses/EPL-2.0.md).

The corresponding Source Code is available under the EPL-2.0 from the [elkjs source revision for this package](https://github.com/kieler/elkjs/tree/624ae90aa37110033a8af59c5ccbb292708b4317), including its build configuration, and the [Eclipse Layout Kernel 0.12.1 sources](https://github.com/eclipse/elk/tree/v0.12.1). Archimaid bundles and minifies the upstream JavaScript without changing its layout implementation.

The upstream JavaScript carries these notices, reproduced below:

```text
/*******************************************************************************
 * Copyright (c) 2017 Kiel University and others.
 *
 * This program and the accompanying materials are made available under the
 * terms of the Eclipse Public License 2.0 which is available at
 * https://www.eclipse.org/legal/epl-2.0.
 *
 * This Source Code may also be made available under the following Secondary
 * Licenses when the conditions for such availability set forth in the Eclipse
 * Public License v. 2.0 are satisfied: GPL-3.0 which is available at
 * https://www.gnu.org/licenses/gpl-3.0-standalone.html.
 *
 * SPDX-License-Identifier: EPL-2.0 OR GPL-3.0-or-later
 *******************************************************************************/
```

```text
/*******************************************************************************
 * Copyright (c) 2021 Kiel University and others.
 *
 * This program and the accompanying materials are made available under the
 * terms of the Eclipse Public License 2.0 which is available at
 * https://www.eclipse.org/legal/epl-2.0.
 *
 * This Source Code may also be made available under the following Secondary
 * Licenses when the conditions for such availability set forth in the Eclipse
 * Public License v. 2.0 are satisfied: GPL-3.0 which is available at
 * https://www.gnu.org/licenses/gpl-3.0-standalone.html.
 *
 * SPDX-License-Identifier: EPL-2.0 OR GPL-3.0-or-later
 *******************************************************************************/
```
