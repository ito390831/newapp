Attribute VB_Name = "modInventoryLink"
'==========================================================
' modInventoryLink.bas  (v11.0.0)
' 在庫ブック連携モジュール
'
' 発注送信成功直後に在庫ブック(MaterialInventory_2026.xlsx)へ
' 入庫数量を自動転記する。
'
' HOMEシート設定:
'   C63: 在庫ブックファイルパス
'   C64: 連携ON/OFF (1=ON / 0=OFF)
'   C65: 重複転記挙動 (1=加算 / 2=上書き / 3=スキップ)
'
' 識別子・文字列リテラル: ASCII
' コメント: 日本語維持 (.basファイルはShift-JIS保存)
' シート参照: CodeName経由
'==========================================================
Option Explicit

' ===== HOMEシート設定セル =====
' Note: HOME_INV_PATH/ONOFF/DUPMODE は modOrderSystem.bas で定義

' ===== 在庫ブック内定数 =====
Private Const INV_MAPPING_SHEET  As String = "_材料マッピング"
Private Const INV_MAPPING_START  As Long = 2    ' データ開始行
Private Const INV_DATE_ROW       As Long = 6    ' 日付行
Private Const INV_SUBHEADER_ROW  As Long = 7    ' 在庫/入庫ヘッダ行
' 工場見出し行(動的検索するが初期値として保持)
Private Const INV_ROW_C_FACTORY   As Long = 8
Private Const INV_ROW_D_FACTORY   As Long = 37
Private Const INV_ROW_AB_FACTORY  As Long = 87
Private Const INV_ROW_D2F_FACTORY As Long = 93

' エラー種別コード
Private Const ERR_SHEET_NOT_FOUND    As String = "SHEET_NOT_FOUND"
Private Const ERR_SHEET_CREATED      As String = "SHEET_CREATED"
Private Const ERR_DATE_NOT_FOUND     As String = "DATE_NOT_FOUND"
Private Const ERR_MATERIAL_NOT_FOUND As String = "MATERIAL_NOT_FOUND"
Private Const ERR_MATERIAL_ADDED     As String = "MATERIAL_ADDED_AS_NEW"
Private Const ERR_OPEN_FAILED        As String = "INVENTORY_OPEN_FAILED"
Private Const ERR_WRITE_FAILED       As String = "WRITE_FAILED"
Private Const ERR_MAPPING_DUPLICATE  As String = "MAPPING_DUPLICATE"

' 在庫ブック参照(開閉セッション管理)
Private g_invWb As Workbook


'==========================================================
' WriteToInventoryBook (Public)
' 1件分の転記エントリポイント
' factory    : "AB"/"C"/"D"/"D2F"
' materialName: 発注ブック上の材料名
' qty        : 発注数量
' deliveryDate: 希望納期
' 戻り値: True=成功(スキップ含む) / False=エラー
'==========================================================
Public Function WriteToInventoryBook( _
    factory As String, _
    materialName As String, _
    qty As Long, _
    deliveryDate As Date _
) As Boolean
    On Error GoTo ErrHandler

    ' --- C64: 連携ON/OFFチェック ---
    Dim wsHome As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    If wsHome Is Nothing Then
        WriteToInventoryBook = False
        Exit Function
    End If

    Dim onoff As Long
    Dim vOnOff As Variant
    vOnOff = wsHome.Range(HOME_INV_ONOFF).Value
    If IsNumeric(vOnOff) Then
        onoff = CLng(vOnOff)
    Else
        onoff = Left(CStr(vOnOff), 1) ' "0"/"1"の先頭文字
        If IsNumeric(onoff) Then onoff = CLng(onoff) Else onoff = 1
    End If
    If onoff = 0 Then
        WriteToInventoryBook = True  ' OFF=スキップ扱いで正常
        Exit Function
    End If

    ' --- C63: 在庫ブックパス取得 ---
    Dim invPath As String
    invPath = Trim(CStr(wsHome.Range(HOME_INV_PATH).Value))
    If invPath = "" Then
        WriteInventoryError ERR_OPEN_FAILED, materialName, factory, qty, deliveryDate, _
            "HOME!C63 在庫ブックパスが未設定"
        WriteToInventoryBook = False
        Exit Function
    End If

    ' --- 在庫ブックを開く(既に開いていれば再利用) ---
    If g_invWb Is Nothing Then
        Set g_invWb = OpenInventoryBook(invPath)
        If g_invWb Is Nothing Then
            WriteToInventoryBook = False
            Exit Function
        End If
    End If

    ' --- 材料名マッピング ---
    Dim invMaterial As String
    invMaterial = LookupMaterialMapping(g_invWb, materialName, factory)
    If invMaterial = "" Then invMaterial = materialName

    ' --- 該当月シート取得/生成 ---
    Dim ws As Worksheet
    Set ws = FindInventorySheet(g_invWb, deliveryDate)
    If ws Is Nothing Then
        WriteToInventoryBook = False
        Exit Function
    End If

    ' --- 日付列特定 ---
    Dim dateCol As Long
    dateCol = FindDateColumn(ws, deliveryDate)
    If dateCol < 0 Then
        WriteInventoryError ERR_DATE_NOT_FOUND, materialName, factory, qty, deliveryDate, _
            "日付 " & Format(deliveryDate, "yyyy/m/d") & " が行6に見つからない"
        WriteToInventoryBook = False
        Exit Function
    End If
    Dim inkoCol As Long
    inkoCol = dateCol + 1  ' 入庫列 = 日付(在庫)列+1

    ' --- 材料行特定/追加 ---
    Dim matRow As Long
    matRow = FindMaterialRow(ws, invMaterial, factory)
    If matRow <= 0 Then
        matRow = AddNewMaterialRow(ws, factory, invMaterial)
        If matRow <= 0 Then
            WriteInventoryError ERR_MATERIAL_NOT_FOUND, materialName, factory, qty, deliveryDate, _
                "材料行の追加に失敗: " & invMaterial
            WriteToInventoryBook = False
            Exit Function
        End If
    End If

    ' --- 入庫列に書込(C65設定に従い加算/上書き/スキップ) ---
    Dim dupMode As Long
    Dim vDup As Variant
    vDup = wsHome.Range(HOME_INV_DUPMODE).Value
    If IsNumeric(vDup) Then
        dupMode = CLng(vDup)
    Else
        Dim sDup As String
        sDup = CStr(vDup)
        If Len(sDup) > 0 And IsNumeric(Left(sDup, 1)) Then
            dupMode = CLng(Left(sDup, 1))
        Else
            dupMode = 1
        End If
    End If
    If dupMode < 1 Or dupMode > 3 Then dupMode = 1

    Dim existing As Variant
    existing = ws.Cells(matRow, inkoCol).Value

    Select Case dupMode
        Case 1  ' 加算
            Dim existVal As Long
            If IsNumeric(existing) And existing <> "" Then
                existVal = CLng(existing)
            Else
                existVal = 0
            End If
            ws.Cells(matRow, inkoCol).Value = existVal + qty
        Case 2  ' 上書き
            ws.Cells(matRow, inkoCol).Value = qty
        Case 3  ' スキップ
            If IsNumeric(existing) And existing <> "" And CLng(existing) > 0 Then
                ' スキップ
            Else
                ws.Cells(matRow, inkoCol).Value = qty
            End If
    End Select

    WriteToInventoryBook = True
    Exit Function
ErrHandler:
    WriteInventoryError ERR_WRITE_FAILED, materialName, factory, qty, deliveryDate, _
        "WriteToInventoryBook エラー: " & Err.Description
    WriteToInventoryBook = False
End Function


'==========================================================
' OpenInventoryBookSession / CloseInventoryBookSession
' 複数件の転記を1セッションで処理するための開閉管理
' ExportPDFAndMail_Individual/Batch から呼ぶ
'==========================================================
Public Sub OpenInventoryBookSession()
    On Error Resume Next
    If Not g_invWb Is Nothing Then Exit Sub  ' 既に開いている
    
    Dim wsHome As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    If wsHome Is Nothing Then Exit Sub
    
    Dim invPath As String
    invPath = Trim(CStr(wsHome.Range(HOME_INV_PATH).Value))
    If invPath = "" Then Exit Sub
    
    Set g_invWb = OpenInventoryBook(invPath)
End Sub

Public Sub CloseInventoryBookSession()
    On Error Resume Next
    If g_invWb Is Nothing Then Exit Sub
    CloseInventoryBook g_invWb
    Set g_invWb = Nothing
End Sub


'==========================================================
' OpenInventoryBook (Private)
' 在庫ブックを開く。既に開いていれば再利用。
'==========================================================
Private Function OpenInventoryBook(path As String) As Workbook
    On Error GoTo ErrHandler
    
    ' 既に開いているか確認
    Dim wb As Workbook
    For Each wb In Workbooks
        If wb.FullName = path Then
            Set OpenInventoryBook = wb
            Exit Function
        End If
    Next wb
    
    ' ファイル存在確認
    If Dir(path) = "" Then
        WriteInventoryError ERR_OPEN_FAILED, "", "", 0, Date, _
            "ファイルが見つからない: " & path
        Set OpenInventoryBook = Nothing
        Exit Function
    End If
    
    Application.ScreenUpdating = False
    Application.Calculation = xlCalculationManual
    Application.EnableEvents = False
    
    Set wb = Workbooks.Open(Filename:=path, ReadOnly:=False, UpdateLinks:=0)
    
    Application.EnableEvents = True
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
    
    Set OpenInventoryBook = wb
    Exit Function
ErrHandler:
    Application.EnableEvents = True
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
    WriteInventoryError ERR_OPEN_FAILED, "", "", 0, Date, _
        "在庫ブックを開けない: " & Err.Description
    Set OpenInventoryBook = Nothing
End Function


'==========================================================
' CloseInventoryBook (Private)
'==========================================================
Private Sub CloseInventoryBook(wb As Workbook)
    On Error Resume Next
    If Not wb Is Nothing Then
        wb.Save
        wb.Close SaveChanges:=False  ' 既にSaveしたのでFalse
    End If
    Set wb = Nothing
End Sub


'==========================================================
' FindInventorySheet (Private)
' 対象年月のシートを返す。無ければ自動生成。
'==========================================================
Private Function FindInventorySheet( _
    wb As Workbook, _
    targetDate As Date _
) As Worksheet
    On Error GoTo ErrHandler
    
    Dim yr As Integer, mo As Integer
    yr = Year(targetDate)
    mo = Month(targetDate)
    
    Dim sheetName As String
    sheetName = "材料在庫" & yr & "." & mo
    
    Dim ws As Worksheet
    For Each ws In wb.Worksheets
        If ws.Name = sheetName Then
            Set FindInventorySheet = ws
            Exit Function
        End If
    Next ws
    
    ' シートが無い→自動生成
    Set ws = CreateInventorySheetFromTemplate(wb, yr, mo)
    If Not ws Is Nothing Then
        WriteInventoryError ERR_SHEET_CREATED, "", "", 0, targetDate, _
            "シート自動生成: " & sheetName
        Set FindInventorySheet = ws
    Else
        WriteInventoryError ERR_SHEET_NOT_FOUND, "", "", 0, targetDate, _
            "シート生成失敗: " & sheetName
        Set FindInventorySheet = Nothing
    End If
    Exit Function
ErrHandler:
    WriteInventoryError ERR_SHEET_NOT_FOUND, "", "", 0, targetDate, _
        "FindInventorySheet エラー: " & Err.Description
    Set FindInventorySheet = Nothing
End Function


'==========================================================
' CreateInventorySheetFromTemplate (Private)
' 在庫シートを新規生成(T3:ハードコード構造)
' 同年の既存シートからA列材料リストをコピー
'==========================================================
Private Function CreateInventorySheetFromTemplate( _
    wb As Workbook, _
    yr As Integer, _
    mo As Integer _
) As Worksheet
    On Error GoTo ErrHandler
    
    Dim newName As String
    newName = "材料在庫" & yr & "." & mo
    
    ' 挿入位置: 同年の前月シートの後ろ、または _材料マッピング の後
    Dim insertAfter As Worksheet
    Set insertAfter = Nothing
    
    Dim prevMo As Integer
    For prevMo = mo - 1 To 1 Step -1
        Dim prevName As String
        prevName = "材料在庫" & yr & "." & prevMo
        Dim ws As Worksheet
        For Each ws In wb.Worksheets
            If ws.Name = prevName Then
                Set insertAfter = ws
                Exit For
            End If
        Next ws
        If Not insertAfter Is Nothing Then Exit For
    Next prevMo
    
    ' 前月が無い場合は末尾に追加
    Dim newWs As Worksheet
    If insertAfter Is Nothing Then
        Set newWs = wb.Worksheets.Add(After:=wb.Worksheets(wb.Worksheets.Count))
    Else
        Set newWs = wb.Worksheets.Add(After:=insertAfter)
    End If
    newWs.Name = newName
    
    Application.ScreenUpdating = False
    Application.Calculation = xlCalculationManual
    
    ' --- 行5: 曜日ヘッダ ---
    Dim lastDay As Integer
    lastDay = Day(DateSerial(yr, mo + 1, 0))
    
    Dim d As Integer
    For d = 1 To lastDay
        Dim dateVal As Date
        dateVal = DateSerial(yr, mo, d)
        Dim stockCol As Long
        stockCol = 3 + (d - 1) * 2
        
        Dim wdNum As Integer
        wdNum = Weekday(dateVal, vbMonday)
        Dim wdStr As String
        Select Case wdNum
            Case 1: wdStr = "月"
            Case 2: wdStr = "火"
            Case 3: wdStr = "水"
            Case 4: wdStr = "木"
            Case 5: wdStr = "金"
            Case 6: wdStr = "土"
            Case 7: wdStr = "日"
        End Select
        
        With newWs.Cells(5, stockCol)
            .Value = wdStr
            .HorizontalAlignment = xlCenter
            .Font.Bold = True
            If wdNum >= 6 Then
                .Interior.Color = RGB(255, 199, 206)  ' 土日:赤系
                .Font.Color = RGB(156, 0, 6)
            Else
                .Interior.Color = RGB(217, 225, 242)  ' 平日:青系
            End If
        End With
        newWs.Cells(5, stockCol + 1).Interior.Color = newWs.Cells(5, stockCol).Interior.Color
        
        ' --- 行6: 日付 ---
        With newWs.Cells(6, stockCol)
            .Value = dateVal
            .NumberFormat = "m/d"
            .HorizontalAlignment = xlCenter
        End With
        newWs.Cells(6, stockCol + 1).Value = ""
        
        ' --- 行7: サブヘッダ ---
        With newWs.Cells(7, stockCol)
            .Value = "在庫"
            .HorizontalAlignment = xlCenter
            .Font.Bold = True
            .Interior.Color = RGB(217, 225, 242)
        End With
        With newWs.Cells(7, stockCol + 1)
            .Value = "入庫"
            .HorizontalAlignment = xlCenter
            .Font.Bold = True
            .Interior.Color = RGB(226, 240, 217)
        End With
    Next d
    
    ' --- 行1: タイトル ---
    newWs.Cells(1, 1).Value = "材料在庫管理 " & yr & "年" & mo & "月"
    newWs.Cells(1, 1).Font.Bold = True
    newWs.Cells(1, 1).Font.Size = 14
    
    ' --- 行7 配合計算列ヘッダ(BW-CM) ---
    Dim calcHeaders As Variant
    calcHeaders = Array("使用数", "総入庫数", "単価", "購入数（Kg）", "購入金額", "", "月間使用量", "残数", "", "材料名", "品番", "内示", "取り数", "1S質量", "使用量", "袋", "＋α")
    Dim hi As Long
    For hi = 0 To UBound(calcHeaders)
        Dim calcCol As Long
        calcCol = 75 + hi  ' BW=75
        If CStr(calcHeaders(hi)) <> "" Then
            With newWs.Cells(7, calcCol)
                .Value = CStr(calcHeaders(hi))
                .HorizontalAlignment = xlCenter
                .Font.Bold = True
                .Interior.Color = RGB(255, 242, 204)
            End With
        End If
    Next hi
    
    ' --- A1列: B列ヘッダ ---
    With newWs.Cells(7, 2)
        .Value = "月初在庫"
        .HorizontalAlignment = xlCenter
        .Font.Bold = True
        .Interior.Color = RGB(217, 225, 242)
    End With
    With newWs.Cells(7, 1)
        .Value = "材料名"
        .HorizontalAlignment = xlCenter
        .Font.Bold = True
        .Interior.Color = RGB(217, 225, 242)
    End With
    
    ' --- 工場見出し行(固定構造) ---
    Dim factRows As Variant
    factRows = Array(Array(8, "C工場"), Array(37, "D工場"), Array(87, "AB工場"), Array(93, "D2F工場"))
    Dim fi As Long
    For fi = LBound(factRows) To UBound(factRows)
        Dim fRow As Long
        fRow = CLng(factRows(fi)(0))
        With newWs.Cells(fRow, 1)
            .Value = CStr(factRows(fi)(1))
            .Font.Bold = True
            .Font.Size = 12
            .Interior.Color = RGB(255, 192, 0)  ' FFFFC000
            .HorizontalAlignment = xlLeft
        End With
    Next fi
    
    ' --- 同年既存シートからA列材料リストをコピー ---
    Dim srcWs As Worksheet
    Set srcWs = Nothing
    Dim chkMo As Integer
    For chkMo = mo - 1 To 1 Step -1
        Dim srcName As String
        srcName = "材料在庫" & yr & "." & chkMo
        Dim tmpWs As Worksheet
        For Each tmpWs In wb.Worksheets
            If tmpWs.Name = srcName Then
                Set srcWs = tmpWs
                Exit For
            End If
        Next tmpWs
        If Not srcWs Is Nothing Then Exit For
    Next chkMo
    
    ' 翌年側への参照も確認(前月シートは前年)
    If srcWs Is Nothing Then
        For chkMo = 12 To 1 Step -1
            Dim srcNamePrev As String
            srcNamePrev = "材料在庫" & (yr - 1) & "." & chkMo
            For Each tmpWs In wb.Worksheets
                If tmpWs.Name = srcNamePrev Then
                    Set srcWs = tmpWs
                    Exit For
                End If
            Next tmpWs
            If Not srcWs Is Nothing Then Exit For
        Next chkMo
    End If
    
    If Not srcWs Is Nothing Then
        ' C工場(9-36), D工場(38-86), AB工場(88-92), D2F工場(94-98)をコピー
        Dim copyRanges As Variant
        copyRanges = Array(Array(9, 36), Array(38, 86), Array(88, 92), Array(94, 98))
        Dim ci As Long
        For ci = LBound(copyRanges) To UBound(copyRanges)
            Dim rStart As Long, rEnd As Long
            rStart = CLng(copyRanges(ci)(0))
            rEnd = CLng(copyRanges(ci)(1))
            Dim rr As Long
            For rr = rStart To rEnd
                Dim matName As Variant
                matName = srcWs.Cells(rr, 1).Value
                If matName <> "" Then
                    newWs.Cells(rr, 1).Value = matName
                End If
            Next rr
        Next ci
    End If
    
    ' 列幅設定
    newWs.Columns(1).ColumnWidth = 28  ' 材料名
    newWs.Columns(2).ColumnWidth = 10  ' 月初在庫
    For d = 1 To lastDay
        Dim cw As Long
        cw = 3 + (d - 1) * 2
        newWs.Columns(cw).ColumnWidth = 7
        newWs.Columns(cw + 1).ColumnWidth = 7
    Next d
    
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
    
    Set CreateInventorySheetFromTemplate = newWs
    Exit Function
ErrHandler:
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
    Set CreateInventorySheetFromTemplate = Nothing
End Function


'==========================================================
' FindMaterialRow (Private)
' 該当工場セクション内でA列から材料名を検索
' 工場見出し行は動的検索(行ズレ対応)
' 戻り値: 行番号 / 0=見つからない
'==========================================================
Private Function FindMaterialRow( _
    ws As Worksheet, _
    materialName As String, _
    factory As String _
) As Long
    On Error GoTo ErrHandler
    
    ' 工場見出し行を動的検索
    Dim factLabel As String
    Select Case factory
        Case "AB":  factLabel = "AB工場"
        Case "C":   factLabel = "C工場"
        Case "D":   factLabel = "D工場"
        Case "D2F": factLabel = "D2F工場"
        Case Else:  factLabel = factory & "工場"
    End Select
    
    Dim sectionStart As Long, sectionEnd As Long
    sectionStart = 0
    sectionEnd = 0
    
    Dim maxRow As Long
    maxRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    If maxRow < 8 Then maxRow = 120
    
    Dim r As Long
    For r = 8 To maxRow
        Dim cellVal As String
        cellVal = Trim(CStr(ws.Cells(r, 1).Value))
        If cellVal = factLabel Then
            sectionStart = r + 1
        ElseIf sectionStart > 0 And sectionEnd = 0 Then
            ' 次の工場見出し行 = セクション終端
            If InStr(cellVal, "工場") > 0 And cellVal <> materialName Then
                ' 別工場の見出しかチェック
                If cellVal = "C工場" Or cellVal = "D工場" Or _
                   cellVal = "AB工場" Or cellVal = "D2F工場" Then
                    sectionEnd = r - 1
                End If
            End If
        End If
    Next r
    If sectionStart > 0 And sectionEnd = 0 Then sectionEnd = maxRow
    
    If sectionStart = 0 Then
        FindMaterialRow = 0
        Exit Function
    End If
    
    ' セクション内A列を走査して完全一致(正規化後)
    Dim normTarget As String
    normTarget = NormalizeMaterialName(materialName)
    For r = sectionStart To sectionEnd
        If NormalizeMaterialName(CStr(ws.Cells(r, 1).Value)) = normTarget Then
            FindMaterialRow = r
            Exit Function
        End If
    Next r
    
    FindMaterialRow = 0
    Exit Function
ErrHandler:
    FindMaterialRow = 0
End Function


'==========================================================
' AddNewMaterialRow (Private)
' 該当工場セクション末尾の空行に材料追加
' 空行が無い場合は次工場見出し直前に行挿入
' 戻り値: 新規行番号 / 0=失敗
'==========================================================
Private Function AddNewMaterialRow( _
    ws As Worksheet, _
    factory As String, _
    materialName As String _
) As Long
    On Error GoTo ErrHandler
    
    Dim factLabel As String
    Select Case factory
        Case "AB":  factLabel = "AB工場"
        Case "C":   factLabel = "C工場"
        Case "D":   factLabel = "D工場"
        Case "D2F": factLabel = "D2F工場"
        Case Else:  factLabel = factory & "工場"
    End Select
    
    Dim maxRow As Long
    maxRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    If maxRow < 8 Then maxRow = 120
    
    ' セクション特定
    Dim sectionStart As Long, nextFactorRow As Long
    sectionStart = 0
    nextFactorRow = 0
    
    Dim r As Long
    For r = 8 To maxRow + 1
        Dim cv As String
        cv = Trim(CStr(ws.Cells(r, 1).Value))
        If cv = factLabel Then
            sectionStart = r + 1
        ElseIf sectionStart > 0 And nextFactorRow = 0 Then
            If cv = "C工場" Or cv = "D工場" Or cv = "AB工場" Or cv = "D2F工場" Then
                nextFactorRow = r
            End If
        End If
    Next r
    
    If sectionStart = 0 Then
        AddNewMaterialRow = 0
        Exit Function
    End If
    
    Dim sectionEnd As Long
    If nextFactorRow > 0 Then
        sectionEnd = nextFactorRow - 1
    Else
        sectionEnd = maxRow
    End If
    
    ' 空行を探す(A列が空)
    Dim insertRow As Long
    insertRow = 0
    For r = sectionStart To sectionEnd
        If Trim(CStr(ws.Cells(r, 1).Value)) = "" Then
            insertRow = r
            Exit For
        End If
    Next r
    
    ' 空行が無い → 次工場見出し直前に行挿入
    If insertRow = 0 Then
        If nextFactorRow > 0 Then
            ws.Rows(nextFactorRow).Insert Shift:=xlDown
            insertRow = nextFactorRow
        Else
            insertRow = sectionEnd + 1
        End If
    End If
    
    ' 材料名書込
    ws.Cells(insertRow, 1).Value = materialName
    
    ' ログ記録
    WriteInventoryError ERR_MATERIAL_ADDED, materialName, factory, 0, Date, _
        "在庫ブックに新規行追加: " & factLabel & " 行" & insertRow
    
    AddNewMaterialRow = insertRow
    Exit Function
ErrHandler:
    AddNewMaterialRow = 0
End Function


'==========================================================
' FindDateColumn (Private)
' 行6から targetDate に一致する列(在庫列)を返す
' 戻り値: 列番号 / -1=見つからない
'==========================================================
Private Function FindDateColumn( _
    ws As Worksheet, _
    targetDate As Date _
) As Long
    On Error GoTo ErrHandler
    
    ' 行6 を C列(3)から走査
    Dim c As Long
    Dim maxCol As Long
    maxCol = 3 + (31 - 1) * 2  ' 最大31日 = BS列=72
    
    For c = 3 To maxCol Step 2
        Dim cellDate As Variant
        cellDate = ws.Cells(INV_DATE_ROW, c).Value
        If IsDate(cellDate) Then
            If CDate(cellDate) = targetDate Then
                FindDateColumn = c
                Exit Function
            End If
        End If
    Next c
    
    FindDateColumn = -1
    Exit Function
ErrHandler:
    FindDateColumn = -1
End Function


'==========================================================
' LookupMaterialMapping (Private)
' _材料マッピング シートで発注名→在庫名を変換
' factory が一致するレコードを優先
' 戻り値: 在庫ブック材料名 / ""=見つからない
'==========================================================
Private Function LookupMaterialMapping( _
    wbInv As Workbook, _
    orderMaterial As String, _
    factory As String _
) As String
    On Error GoTo ErrHandler
    
    Dim wsMap As Worksheet
    Set wsMap = Nothing
    Dim ws As Worksheet
    For Each ws In wbInv.Worksheets
        If ws.Name = INV_MAPPING_SHEET Then
            Set wsMap = ws
            Exit For
        End If
    Next ws
    
    If wsMap Is Nothing Then
        LookupMaterialMapping = ""
        Exit Function
    End If
    
    Dim lastRow As Long
    lastRow = wsMap.Cells(wsMap.Rows.Count, 1).End(xlUp).Row
    If lastRow < INV_MAPPING_START Then
        LookupMaterialMapping = ""
        Exit Function
    End If
    
    Dim matchCount As Long
    Dim firstMatch As String
    matchCount = 0
    firstMatch = ""
    Dim factoryMatch As String
    factoryMatch = ""
    
    Dim normOrder As String
    normOrder = NormalizeMaterialName(orderMaterial)
    
    Dim r As Long
    For r = INV_MAPPING_START To lastRow
        Dim rawName As String
        rawName = CStr(wsMap.Cells(r, 1).Value)
        ' ヘルプ行除外: 空セル / 「【」先頭 / 「例:」「例：」先頭
        Dim trimmed As String
        trimmed = Trim(rawName)
        If trimmed = "" Then GoTo NextMapRow
        If Left(trimmed, 1) = ChrW(&H3010) Then GoTo NextMapRow  ' 【
        If Left(trimmed, 2) = "例:" Then GoTo NextMapRow
        If Left(trimmed, 2) = "例" & ChrW(&HFF1A) Then GoTo NextMapRow  ' 例：(全角)
        
        Dim orderName As String
        orderName = NormalizeMaterialName(rawName)
        If orderName = normOrder Then
            matchCount = matchCount + 1
            Dim invName As String
            invName = Trim(CStr(wsMap.Cells(r, 2).Value))
            Dim factCol As String
            factCol = Trim(CStr(wsMap.Cells(r, 3).Value))
            If firstMatch = "" Then firstMatch = invName
            ' 工場一致を優先
            If factCol = factory Or factCol = "" Then
                If factoryMatch = "" Then factoryMatch = invName
            End If
        End If
NextMapRow:
    Next r
    
    If matchCount > 1 Then
        WriteInventoryError ERR_MAPPING_DUPLICATE, orderMaterial, factory, 0, Date, _
            "マッピング重複 " & matchCount & "件 → 最初の1件を使用"
    End If
    
    If factoryMatch <> "" Then
        LookupMaterialMapping = factoryMatch
    Else
        LookupMaterialMapping = firstMatch
    End If
    
    Exit Function
ErrHandler:
    LookupMaterialMapping = ""
End Function


'==========================================================
' NormalizeMaterialName (Private) - v11.0.0
' 材料名正規化(project仕様):
'   1. 全角スペース → 半角スペース
'   2. 連続スペース → 1個
'   3. 前後Trim
'==========================================================
Private Function NormalizeMaterialName(s As String) As String
    Dim t As String
    t = Replace(s, ChrW(&H3000), " ")  ' 全角SP→半角SP
    Do While InStr(t, "  ") > 0
        t = Replace(t, "  ", " ")        ' 連続SP→1個
    Loop
    NormalizeMaterialName = Trim(t)
End Function


'==========================================================
' WriteInventoryError (Private)
' 発注ブックの転記エラーシートにログを追記
'==========================================================
Private Sub WriteInventoryError( _
    errType As String, _
    materialName As String, _
    factory As String, _
    qty As Long, _
    deliveryDate As Date, _
    msg As String _
)
    On Error Resume Next
    
    Dim wsErr As Worksheet
    Set wsErr = GetSheetByCodeName("shInventoryError")
    If wsErr Is Nothing Then Exit Sub
    
    Dim r As Long
    r = wsErr.Cells(wsErr.Rows.Count, 1).End(xlUp).Row + 1
    If r < 6 Then r = 6
    
    wsErr.Cells(r, 1).Value = Now
    wsErr.Cells(r, 1).NumberFormat = "yyyy/m/d hh:mm:ss"
    wsErr.Cells(r, 2).Value = materialName
    wsErr.Cells(r, 3).Value = factory
    wsErr.Cells(r, 4).Value = qty
    wsErr.Cells(r, 5).Value = deliveryDate
    wsErr.Cells(r, 5).NumberFormat = "yyyy/m/d"
    wsErr.Cells(r, 6).Value = errType
    wsErr.Cells(r, 7).Value = msg
    wsErr.Cells(r, 8).Value = ""  ' 対処状態(空欄)
    
    ' INFOレベルは色なし、WARNは黄、ERRORは赤
    Select Case errType
        Case ERR_SHEET_CREATED, ERR_MATERIAL_ADDED
            wsErr.Rows(r).Interior.Color = RGB(255, 255, 204)
        Case ERR_MAPPING_DUPLICATE
            wsErr.Rows(r).Interior.Color = RGB(255, 235, 156)
        Case ERR_OPEN_FAILED, ERR_WRITE_FAILED, ERR_MATERIAL_NOT_FOUND, _
             ERR_DATE_NOT_FOUND, ERR_SHEET_NOT_FOUND
            wsErr.Rows(r).Interior.Color = RGB(255, 199, 206)
    End Select
    
    ' 発注ブックのメインログにも要約記録
    WriteLog LOG_WARN, "modInventoryLink", errType & "|" & factory & "|" & materialName & "|" & msg
End Sub


'==========================================================
' SelectInventoryPath (Public)
' HOMEシートのC63に在庫ブックパスを設定するダイアログ
'==========================================================
Public Sub SelectInventoryPath()
    On Error GoTo ErrHandler
    
    Dim fd As FileDialog
    Set fd = Application.FileDialog(msoFileDialogFilePicker)
    fd.Title = "在庫ブックを選択"
    fd.Filters.Clear
    fd.Filters.Add "Excel", "*.xlsx;*.xlsm"
    If fd.Show <> -1 Then Exit Sub
    
    Dim wsHome As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    If wsHome Is Nothing Then Exit Sub
    
    wsHome.Range(HOME_INV_PATH).Value = fd.SelectedItems(1)
    
    MsgBox "在庫ブックパスを設定しました:" & vbCrLf & fd.SelectedItems(1), vbInformation
    Exit Sub
ErrHandler:
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' TestInventoryConnection (Public)
' HOME「接続テスト」ボタン用
'==========================================================
Public Sub TestInventoryConnection()
    On Error GoTo ErrHandler
    
    Dim wsHome As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    If wsHome Is Nothing Then
        MsgBox "HOMEシートが見つかりません", vbCritical
        Exit Sub
    End If
    
    Dim invPath As String
    invPath = Trim(CStr(wsHome.Range(HOME_INV_PATH).Value))
    If invPath = "" Then
        MsgBox "HOME!C63 在庫ブックパスが未設定です", vbExclamation
        Exit Sub
    End If
    
    Dim wb As Workbook
    Set wb = OpenInventoryBook(invPath)
    
    If wb Is Nothing Then
        MsgBox "在庫ブックを開けませんでした:" & vbCrLf & invPath, vbCritical
        Exit Sub
    End If
    
    ' シート数と材料マッピングの存在を確認
    Dim shCount As Long
    shCount = wb.Worksheets.Count
    Dim hasMapping As Boolean
    hasMapping = False
    Dim ws As Worksheet
    For Each ws In wb.Worksheets
        If ws.Name = INV_MAPPING_SHEET Then hasMapping = True
    Next ws
    
    CloseInventoryBook wb
    
    MsgBox "接続OK" & vbCrLf & vbCrLf & _
           "パス: " & invPath & vbCrLf & _
           "シート数: " & shCount & vbCrLf & _
           "_材料マッピング: " & IIf(hasMapping, "あり", "なし"), vbInformation
    Exit Sub
ErrHandler:
    MsgBox "接続テストエラー: " & Err.Description, vbCritical
End Sub
