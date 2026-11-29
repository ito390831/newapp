Attribute VB_Name = "modOrderSystem"
'==========================================================
' modOrderSystem.bas  (v11.0.0 - 2026/05/29 改訂)
' 材料発注書システム メインモジュール
'
' 主要変更:
' - 工場別送信方式: 「PDF出力&メール送信」実行時に工場選択ダイアログ
' - 当日出力シート: 工場グループ化・各グループ内で納期順ソート
' - 出力列: No / 工場 / 材料名 / 数量 / 希望納期 / 置場
' - 数量0の曜日は出力しない
' - 「当日入力分プレビュー」(GenerateTodayList): 全工場分プレビュー
'==========================================================
Option Explicit

' ===== 定数定義 =====
Public Const APP_VERSION  As String = "v11.0.0"
Public Const DATA_START_ROW As Long = 11
Public Const DATA_END_ROW   As Long = 60
Public Const HEADER_DATE_ROW As Long = 9

' 列番号定義
Public Const COL_NO       As Long = 1
Public Const COL_INDATE   As Long = 2
Public Const COL_NAME     As Long = 3
Public Const COL_CLASS    As Long = 4
Public Const COL_LOC      As Long = 5
Public Const COL_LEADTIME As Long = 6
Public Const COL_NOTE     As Long = 7
Public Const COL_SENT     As Long = 8

Public Const COL_QTY_MON  As Long = 9
Public Const COL_DATE_MON As Long = 10
Public Const COL_QTY_FRI  As Long = 17
Public Const COL_DATE_FRI As Long = 18
Public Const COL_LAST     As Long = 18

' ===== ログレベル =====
Public Const LOG_ALL   As Long = 1
Public Const LOG_WARN  As Long = 2
Public Const LOG_ERROR As Long = 3

' ===== HOMEシート設定セル =====
Public Const HOME_MAIL_TO   As String = "C30"
Public Const HOME_MAIL_SUBJ As String = "C31"
Public Const HOME_MAIL_CC   As String = "C32"
Public Const HOME_PDF_DIR   As String = "C33"
Public Const HOME_PWD       As String = "C34"
Public Const HOME_FACTORY   As String = "C35"
Public Const HOME_HONSHA    As String = "C36"
Public Const HOME_SENDER    As String = "C37"
Public Const HOME_BACKUP    As String = "C56"
Public Const HOME_HISTORY   As String = "C57"
Public Const HOME_A11Y      As String = "C58"
Public Const HOME_LOGLEVEL  As String = "C59"
Public Const HOME_BK_DAILY  As String = "C60"
Public Const HOME_BK_MONTH  As String = "C61"
Public Const HOME_HOL_WARN  As String = "C62"
Public Const HOME_INV_PATH    As String = "C63"
Public Const HOME_INV_ONOFF   As String = "C64"
Public Const HOME_INV_DUPMODE As String = "C65"


'==========================================================
' Auto_OnOpen
'==========================================================
Public Sub Auto_OnOpen()
    On Error GoTo ErrHandler
    
    WriteLog LOG_ALL, "Auto_OnOpen", "ブック起動 " & APP_VERSION
    
    AutoBackupOnOpen
    RefreshWeek
    CheckHolidayDeadline
    
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "Auto_OnOpen", "起動エラー: " & Err.Description
End Sub


'==========================================================
' RefreshWeek
'==========================================================
Public Sub RefreshWeek()
    On Error GoTo ErrHandler
    Application.ScreenUpdating = False
    
    Dim factories As Variant
    factories = Array("shFactoryAB", "shFactoryC", "shFactoryD", "shFactoryD2F")
    
    Dim i As Long
    For i = LBound(factories) To UBound(factories)
        Dim ws As Worksheet
        Set ws = GetSheetByCodeName(CStr(factories(i)))
        If Not ws Is Nothing Then
            ws.Range("F3").Formula = "=TODAY()-WEEKDAY(TODAY(),3)"
            ws.Range("F4").Formula = "=NOW()"
        End If
    Next i
    
    Application.ScreenUpdating = True
    WriteLog LOG_ALL, "RefreshWeek", "全工場の週日付を更新"
    
    MsgBox "週リフレッシュ完了", vbInformation
    Exit Sub
ErrHandler:
    Application.ScreenUpdating = True
    WriteLog LOG_ERROR, "RefreshWeek", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' RefreshSummary
'==========================================================
Public Sub RefreshSummary()
    On Error GoTo ErrHandler
    Application.ScreenUpdating = False
    
    Dim wsSum As Worksheet
    Set wsSum = GetSheetByCodeName("shSummary")
    If wsSum Is Nothing Then GoTo ErrHandler
    
    Dim lastRow As Long
    lastRow = wsSum.Cells(wsSum.Rows.Count, 1).End(xlUp).Row
    If lastRow >= 8 Then
        wsSum.Range("A8:O" & lastRow).Clear
    End If
    
    Dim factories As Variant
    factories = Array(Array("shFactoryAB", "AB"), _
                      Array("shFactoryC", "C"), _
                      Array("shFactoryD", "D"), _
                      Array("shFactoryD2F", "D2F"))
    
    Dim outRow As Long, no As Long
    outRow = 8 : no = 1
    
    Dim i As Long
    For i = LBound(factories) To UBound(factories)
        Dim ws As Worksheet
        Set ws = GetSheetByCodeName(CStr(factories(i)(0)))
        If Not ws Is Nothing Then
            Dim r As Long
            For r = DATA_START_ROW To DATA_END_ROW
                If Trim(CStr(ws.Cells(r, COL_NAME).Value)) <> "" Then
                    Dim qtyTotal As Double
                    qtyTotal = SafeNum(ws.Cells(r, COL_QTY_MON)) _
                             + SafeNum(ws.Cells(r, 11)) _
                             + SafeNum(ws.Cells(r, 13)) _
                             + SafeNum(ws.Cells(r, 15)) _
                             + SafeNum(ws.Cells(r, COL_QTY_FRI))
                    
                    If qtyTotal > 0 Then
                        wsSum.Cells(outRow, 1).Value = no
                        wsSum.Cells(outRow, 2).Value = factories(i)(1)
                        If IsDate(ws.Cells(r, COL_INDATE).Value) Then
                            wsSum.Cells(outRow, 3).Value = ws.Cells(r, COL_INDATE).Value
                            wsSum.Cells(outRow, 3).NumberFormat = "m/d (aaa)"
                        End If
                        wsSum.Cells(outRow, 4).Value = ws.Cells(r, COL_NAME).Value
                        wsSum.Cells(outRow, 5).Value = ws.Cells(r, COL_CLASS).Value
                        wsSum.Cells(outRow, 6).Value = ws.Cells(r, COL_LOC).Value
                        wsSum.Cells(outRow, 7).Value = ws.Cells(r, COL_LEADTIME).Value
                        wsSum.Cells(outRow, 8).Value = ws.Cells(r, COL_NOTE).Value
                        wsSum.Cells(outRow, 9).Value = SafeNum(ws.Cells(r, COL_QTY_MON))
                        wsSum.Cells(outRow, 10).Value = SafeNum(ws.Cells(r, 11))
                        wsSum.Cells(outRow, 11).Value = SafeNum(ws.Cells(r, 13))
                        wsSum.Cells(outRow, 12).Value = SafeNum(ws.Cells(r, 15))
                        wsSum.Cells(outRow, 13).Value = SafeNum(ws.Cells(r, COL_QTY_FRI))
                        wsSum.Cells(outRow, 14).Formula = "=SUM(I" & outRow & ":M" & outRow & ")"
                        wsSum.Cells(outRow, 15).Value = ws.Cells(r, COL_SENT).Value
                        outRow = outRow + 1
                        no = no + 1
                    End If
                End If
            Next r
        End If
    Next i
    
    If outRow > 8 Then
        With wsSum.Range("A8:O" & (outRow - 1)).Borders
            .LineStyle = xlContinuous
            .Color = RGB(191, 191, 191)
        End With
    End If
    
    Application.ScreenUpdating = True
    WriteLog LOG_ALL, "RefreshSummary", "集計完了 " & (outRow - 8) & "行"
    
    MsgBox "全体集計を更新しました(" & (outRow - 8) & "行)", vbInformation
    Exit Sub
ErrHandler:
    Application.ScreenUpdating = True
    WriteLog LOG_ERROR, "RefreshSummary", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' ValidateAllInputs
'==========================================================
Public Sub ValidateAllInputs()
    On Error GoTo ErrHandler
    
    Dim factories As Variant
    factories = Array(Array("shFactoryAB", "AB"), _
                      Array("shFactoryC", "C"), _
                      Array("shFactoryD", "D"), _
                      Array("shFactoryD2F", "D2F"))
    
    Dim errCount As Long
    Dim warnings As String
    errCount = 0
    
    Dim i As Long
    For i = LBound(factories) To UBound(factories)
        Dim ws As Worksheet
        Set ws = GetSheetByCodeName(CStr(factories(i)(0)))
        If Not ws Is Nothing Then
            Dim r As Long
            For r = DATA_START_ROW To DATA_END_ROW
                If Trim(CStr(ws.Cells(r, COL_NAME).Value)) <> "" Then
                    If Trim(CStr(ws.Cells(r, COL_CLASS).Value)) = "" Then
                        warnings = warnings & "・" & factories(i)(1) & "工場 行" & r & ": マスタに無い材料名" & vbCrLf
                        errCount = errCount + 1
                    End If
                    
                    Dim wd As Long
                    For wd = 0 To 4
                        Dim qcol As Long, dcol As Long
                        qcol = COL_QTY_MON + wd * 2
                        dcol = COL_DATE_MON + wd * 2
                        
                        Dim qv As Variant
                        qv = ws.Cells(r, qcol).Value
                        If IsNumeric(qv) And qv <> "" Then
                            If qv <> Int(qv) Then
                                warnings = warnings & "・" & factories(i)(1) & "工場 行" & r & " " & WdLabel(wd) & ": 数量は整数のみ" & vbCrLf
                                errCount = errCount + 1
                            End If
                            If qv < 0 Then
                                warnings = warnings & "・" & factories(i)(1) & "工場 行" & r & " " & WdLabel(wd) & ": 負数不可" & vbCrLf
                                errCount = errCount + 1
                            End If
                            
                            If qv > 0 Then
                                If Not IsDate(ws.Cells(r, dcol).Value) Then
                                    warnings = warnings & "・" & factories(i)(1) & "工場 行" & r & " " & WdLabel(wd) & ": 納期未入力" & vbCrLf
                                    errCount = errCount + 1
                                ElseIf CDate(ws.Cells(r, dcol).Value) < Date Then
                                    warnings = warnings & "・" & factories(i)(1) & "工場 行" & r & " " & WdLabel(wd) & ": 納期が過去日" & vbCrLf
                                    errCount = errCount + 1
                                End If
                            End If
                        End If
                    Next wd
                End If
            Next r
        End If
    Next i
    
    If errCount = 0 Then
        MsgBox "入力検証: エラー無し", vbInformation
        WriteLog LOG_ALL, "ValidateAllInputs", "エラー無し"
    Else
        MsgBox errCount & "件のエラー検出:" & vbCrLf & vbCrLf & warnings, vbExclamation
        WriteLog LOG_WARN, "ValidateAllInputs", errCount & "件のエラー"
    End If
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "ValidateAllInputs", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' GenerateTodayList
' 全工場分の当日入力&未送信データを工場別グループ化・納期順で当日出力シートに展開
' プレビュー用途。実際の送信はExportPDFAndMailで工場別に行う。
'==========================================================
Public Sub GenerateTodayList()
    On Error GoTo ErrHandler
    
    Dim count As Long
    count = BuildTodayOutput("ALL")
    
    If count = 0 Then
        MsgBox "本日入力&未送信のデータがありません。", vbInformation
    Else
        MsgBox "本日入力分(未送信): " & count & "件 抽出" & vbCrLf & vbCrLf & _
               "※プレビューです。実際の送信は「PDF出力&メール送信」で工場別に実施してください。", vbInformation
    End If
    
    WriteLog LOG_ALL, "GenerateTodayList", "プレビュー " & count & "件"
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "GenerateTodayList", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' BuildTodayOutput (Private)
' 当日出力シートを構築。filterFactory="ALL"なら全工場、それ以外なら指定工場のみ。
' 戻り値: 出力行数(0なら該当データなし)
'==========================================================
Private Function BuildTodayOutput(filterFactory As String) As Long
    On Error GoTo ErrHandler
    Application.ScreenUpdating = False
    
    Dim wsToday As Worksheet
    Set wsToday = GetSheetByCodeName("shToday")
    If wsToday Is Nothing Then
        BuildTodayOutput = 0
        Exit Function
    End If
    
    ' クリア(8行目以降)
    Dim lastRow As Long
    lastRow = wsToday.Cells(wsToday.Rows.Count, 1).End(xlUp).Row
    If lastRow >= 8 Then
        wsToday.Range("A8:H" & lastRow).Clear
    End If
    
    Dim factories As Variant
    factories = Array(Array("shFactoryAB", "AB"), _
                      Array("shFactoryC", "C"), _
                      Array("shFactoryD", "D"), _
                      Array("shFactoryD2F", "D2F"))
    
    ' データ収集(動的配列)
    ' 1要素: factory_label, factory_code, src_row, name, location, qty, due_date
    Dim records() As Variant
    Dim recCount As Long
    recCount = 0
    ReDim records(1 To 1000, 1 To 7)
    
    Dim today_ As Date
    today_ = Date
    
    Dim i As Long
    For i = LBound(factories) To UBound(factories)
        Dim factCode As String, factLabel As String
        factCode = CStr(factories(i)(0))
        factLabel = CStr(factories(i)(1))
        
        ' フィルタチェック
        If filterFactory <> "ALL" And filterFactory <> factLabel Then GoTo NextFactory
        
        Dim ws As Worksheet
        Set ws = GetSheetByCodeName(factCode)
        If ws Is Nothing Then GoTo NextFactory
        
        Dim r As Long
        For r = DATA_START_ROW To DATA_END_ROW
            If Trim(CStr(ws.Cells(r, COL_NAME).Value)) <> "" Then
                ' 当日入力&未送信判定
                Dim isToday As Boolean
                isToday = False
                If IsDate(ws.Cells(r, COL_INDATE).Value) Then
                    If CDate(ws.Cells(r, COL_INDATE).Value) = today_ Then isToday = True
                End If
                
                Dim isUnsent As Boolean
                isUnsent = (Trim(CStr(ws.Cells(r, COL_SENT).Value)) = "")
                
                If isToday And isUnsent Then
                    ' 各曜日の数量>0のみ展開
                    Dim wd As Long
                    For wd = 0 To 4
                        Dim qcol As Long, dcol As Long
                        qcol = COL_QTY_MON + wd * 2
                        dcol = COL_DATE_MON + wd * 2
                        
                        Dim qv As Variant
                        qv = ws.Cells(r, qcol).Value
                        If IsNumeric(qv) And qv <> "" Then
                            If qv > 0 Then
                                Dim dv As Variant
                                dv = ws.Cells(r, dcol).Value
                                
                                recCount = recCount + 1
                                records(recCount, 1) = factLabel       ' 工場ラベル
                                records(recCount, 2) = factCode        ' 工場CodeName
                                records(recCount, 3) = r               ' ソース行
                                records(recCount, 4) = ws.Cells(r, COL_NAME).Value
                                records(recCount, 5) = ws.Cells(r, COL_LOC).Value
                                records(recCount, 6) = CDbl(qv)
                                If IsDate(dv) Then
                                    records(recCount, 7) = CDate(dv)
                                Else
                                    records(recCount, 7) = 0
                                End If
                            End If
                        End If
                    Next wd
                End If
            End If
        Next r
NextFactory:
    Next i
    
    If recCount = 0 Then
        Application.ScreenUpdating = True
        BuildTodayOutput = 0
        Exit Function
    End If
    
    ' ソート: 工場順(AB→C→D→D2F)→納期昇順
    Dim a As Long, b As Long
    For a = 1 To recCount - 1
        For b = a + 1 To recCount
            Dim swap As Boolean
            swap = False
            Dim fa As String, fb As String
            fa = CStr(records(a, 1))
            fb = CStr(records(b, 1))
            ' 工場順序: AB=1, C=2, D=3, D2F=4
            Dim fao As Long, fbo As Long
            fao = FactoryOrder(fa)
            fbo = FactoryOrder(fb)
            
            If fao > fbo Then
                swap = True
            ElseIf fao = fbo Then
                Dim da As Date, db As Date
                If IsDate(records(a, 7)) Then da = CDate(records(a, 7))
                If IsDate(records(b, 7)) Then db = CDate(records(b, 7))
                If da > db Then swap = True
            End If
            
            If swap Then
                Dim col As Long, tmp As Variant
                For col = 1 To 7
                    tmp = records(a, col)
                    records(a, col) = records(b, col)
                    records(b, col) = tmp
                Next col
            End If
        Next b
    Next a
    
    ' 当日出力シートへ書き出し(工場グループ化)
    Dim outRow As Long, no As Long
    outRow = 8 : no = 1
    Dim lastFactory As String
    lastFactory = ""
    
    For i = 1 To recCount
        Dim curFactory As String
        curFactory = CStr(records(i, 1))
        
        ' グループ見出し行(工場変わり目)
        If curFactory <> lastFactory Then
            wsToday.Cells(outRow, 1).Value = "■ " & curFactory & "工場"
            wsToday.Range(wsToday.Cells(outRow, 1), wsToday.Cells(outRow, 8)).Merge
            wsToday.Cells(outRow, 1).Font.Bold = True
            wsToday.Cells(outRow, 1).Font.Color = RGB(255, 255, 255)
            wsToday.Cells(outRow, 1).Interior.Color = RGB(68, 114, 196)
            wsToday.Cells(outRow, 1).HorizontalAlignment = xlLeft
            wsToday.Cells(outRow, 1).Font.Size = 11
            outRow = outRow + 1
            lastFactory = curFactory
            no = 1
        End If
        
        ' データ行
        wsToday.Cells(outRow, 1).Value = no
        wsToday.Cells(outRow, 1).HorizontalAlignment = xlCenter
        wsToday.Cells(outRow, 2).Value = curFactory
        wsToday.Cells(outRow, 2).HorizontalAlignment = xlCenter
        wsToday.Cells(outRow, 3).Value = records(i, 4)              ' 材料名
        wsToday.Cells(outRow, 4).Value = records(i, 6)              ' 数量
        wsToday.Cells(outRow, 4).HorizontalAlignment = xlRight
        wsToday.Cells(outRow, 4).NumberFormat = "#,##0"
        If IsDate(records(i, 7)) Then
            wsToday.Cells(outRow, 5).Value = records(i, 7)           ' 希望納期
            wsToday.Cells(outRow, 5).NumberFormat = "m/d (aaa)"
            wsToday.Cells(outRow, 5).HorizontalAlignment = xlCenter
        End If
        wsToday.Cells(outRow, 6).Value = records(i, 5)              ' 置場
        ' G列: ソース追跡 (factCode!row)
        wsToday.Cells(outRow, 7).Value = CStr(records(i, 2)) & "!" & CStr(records(i, 3))
        wsToday.Cells(outRow, 7).Font.Color = RGB(200, 200, 200)
        wsToday.Cells(outRow, 7).Font.Size = 8
        
        outRow = outRow + 1
        no = no + 1
    Next i
    
    ' 罫線(データ行のみ)
    If outRow > 8 Then
        With wsToday.Range("A8:F" & (outRow - 1)).Borders
            .LineStyle = xlContinuous
            .Color = RGB(191, 191, 191)
        End With
    End If
    
    Application.ScreenUpdating = True
    BuildTodayOutput = recCount
    Exit Function
ErrHandler:
    Application.ScreenUpdating = True
    WriteLog LOG_ERROR, "BuildTodayOutput", Err.Description
    BuildTodayOutput = -1
End Function


' 工場順序(ソート用)
Private Function FactoryOrder(factLabel As String) As Long
    Select Case factLabel
        Case "AB":  FactoryOrder = 1
        Case "C":   FactoryOrder = 2
        Case "D":   FactoryOrder = 3
        Case "D2F": FactoryOrder = 4
        Case Else:  FactoryOrder = 99
    End Select
End Function


Private Function SelectSendModeDialog() As String
    Dim msg As String
    msg = "送信方式を選択してください:" & vbCrLf & vbCrLf & _
          "  1: 個別送信(1工場のみ)" & vbCrLf & _
          "  2: 一括送信(全工場まとめて1メール)"
    
    Dim ans As String
    ans = InputBox(msg, "送信方式選択 - PDF出力&メール送信")
    
    Select Case Trim(ans)
        Case "1": SelectSendModeDialog = "INDIVIDUAL"
        Case "2": SelectSendModeDialog = "BATCH"
        Case Else: SelectSendModeDialog = ""
    End Select
End Function


'==========================================================
' SelectFactoryDialog
' 個別送信時の工場選択ダイアログ
' 戻り値: "AB"/"C"/"D"/"D2F"/""(キャンセル)
'==========================================================
Private Function SelectFactoryDialog() As String
    Dim msg As String
    msg = "送信する工場の番号を入力してください:" & vbCrLf & vbCrLf & _
          "  1: AB工場" & vbCrLf & _
          "  2: C工場" & vbCrLf & _
          "  3: D工場" & vbCrLf & _
          "  4: D2F工場"
    
    Dim ans As String
    ans = InputBox(msg, "工場選択 - PDF出力&メール送信")
    
    Select Case Trim(ans)
        Case "1": SelectFactoryDialog = "AB"
        Case "2": SelectFactoryDialog = "C"
        Case "3": SelectFactoryDialog = "D"
        Case "4": SelectFactoryDialog = "D2F"
        Case Else: SelectFactoryDialog = ""
    End Select
End Function


'==========================================================
' ExportPDFAndMail
' 1. 工場選択ダイアログ表示
' 2. 当該工場の当日入力&未送信を当日出力シートへ展開
' 3. PDF生成
' 4. Outlookでメール下書き表示
' 5. 対象行をロック+送信状態セット
'==========================================================
Public Sub ExportPDFAndMail()
    On Error GoTo ErrHandler
    
    ' 送信方式選択
    Dim mode As String
    mode = SelectSendModeDialog()
    If mode = "" Then
        MsgBox "キャンセルされました。", vbInformation
        Exit Sub
    End If
    
    If mode = "INDIVIDUAL" Then
        ExportPDFAndMail_Individual
    ElseIf mode = "BATCH" Then
        ExportPDFAndMail_Batch
    End If
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "ExportPDFAndMail", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' ExportPDFAndMail_Individual (Private)
' 個別送信: 1工場のみ
'==========================================================
Private Sub ExportPDFAndMail_Individual()
    On Error GoTo ErrHandler
    
    Dim factLabel As String
    factLabel = SelectFactoryDialog()
    If factLabel = "" Then
        MsgBox "キャンセルされました。", vbInformation
        Exit Sub
    End If
    
    Dim count As Long
    count = BuildTodayOutput(factLabel)
    
    If count = 0 Then
        MsgBox factLabel & "工場の本日入力&未送信データがありません。", vbExclamation
        Exit Sub
    ElseIf count < 0 Then
        MsgBox "当日出力シートの構築に失敗しました。", vbCritical
        Exit Sub
    End If
    
    Dim wsHome As Worksheet, wsToday As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Set wsToday = GetSheetByCodeName("shToday")
    
    Dim pdfDir As String, mailTo As String, mailCC As String, subjTpl As String
    Dim honsha As String
    pdfDir = CStr(wsHome.Range(HOME_PDF_DIR).Value)
    mailTo = CStr(wsHome.Range(HOME_MAIL_TO).Value)
    mailCC = CStr(wsHome.Range(HOME_MAIL_CC).Value)
    subjTpl = CStr(wsHome.Range(HOME_MAIL_SUBJ).Value)
    honsha = CStr(wsHome.Range(HOME_HONSHA).Value)
    
    If Trim(pdfDir) = "" Or Trim(mailTo) = "" Then
        MsgBox "HOME!C30(宛先)とC33(PDF出力先)を設定してください", vbExclamation
        Exit Sub
    End If
    
    If Dir(pdfDir, vbDirectory) = "" Then
        MsgBox "PDF出力先フォルダが存在しません: " & pdfDir, vbCritical
        Exit Sub
    End If
    
    Dim pdfPath As String
    Dim sep As String
    sep = IIf(Right(pdfDir, 1) = "\", "", "\")
    pdfPath = pdfDir & sep & "材料発注書_" & factLabel & "_" & Format(Now, "yyyymmdd_hhmmss") & ".pdf"
    
    wsToday.ExportAsFixedFormat Type:=xlTypePDF, Filename:=pdfPath, _
        Quality:=xlQualityStandard, IncludeDocProperties:=True, _
        IgnorePrintAreas:=False, OpenAfterPublish:=False
    
    Dim subj As String
    subj = subjTpl
    subj = Replace(subj, "{YYYY/MM/DD}", Format(Date, "yyyy/mm/dd"))
    subj = Replace(subj, "{FACTORY}", factLabel)
    
    Dim olApp As Object, olMail As Object
    On Error Resume Next
    Set olApp = GetObject(, "Outlook.Application")
    If olApp Is Nothing Then Set olApp = CreateObject("Outlook.Application")
    On Error GoTo ErrHandler
    
    Set olMail = olApp.CreateItem(0)
    With olMail
        .To = mailTo
        If Trim(mailCC) <> "" Then .CC = mailCC
        .Subject = subj
        .Body = honsha & " 御中" & vbCrLf & vbCrLf & _
                "お世話になっております。" & vbCrLf & _
                factLabel & "工場の本日入力分材料発注を送付いたします。" & vbCrLf & _
                "PDF添付の通りご手配のほど宜しくお願い申し上げます。" & vbCrLf & vbCrLf & _
                "工場: " & factLabel & "工場" & vbCrLf & _
                "送信日時: " & Format(Now, "yyyy/mm/dd hh:mm") & vbCrLf & _
                "送信元: " & CStr(wsHome.Range(HOME_SENDER).Value) & vbCrLf & vbCrLf & _
                "--" & vbCrLf & _
                "材料発注書システム " & APP_VERSION
        .Attachments.Add pdfPath
        .Display
    End With
    
    ' --- 在庫ブック転記(v11.0.0) ---
    ' project rules: メール作成成功後・MarkSentRowsForFactory呼出前
    Dim invErrCount As Long
    invErrCount = 0
    Dim factCodeInv As String
    Select Case factLabel
        Case "AB":  factCodeInv = "shFactoryAB"
        Case "C":   factCodeInv = "shFactoryC"
        Case "D":   factCodeInv = "shFactoryD"
        Case "D2F": factCodeInv = "shFactoryD2F"
    End Select
    Dim wsFInv As Worksheet
    Set wsFInv = GetSheetByCodeName(factCodeInv)
    If Not wsFInv Is Nothing Then
        On Error Resume Next
        OpenInventoryBookSession
        Dim riInv As Long
        For riInv = DATA_START_ROW To DATA_END_ROW
            If Trim(CStr(wsFInv.Cells(riInv, COL_NAME).Value)) <> "" Then
                ' COL_SENT空チェック: 既送信行を在庫転記対象から除外(同日2回目実行時の重複転記防止)
                If Trim(CStr(wsFInv.Cells(riInv, COL_SENT).Value)) = "" Then
                    If IsDate(wsFInv.Cells(riInv, COL_INDATE).Value) Then
                        If CDate(wsFInv.Cells(riInv, COL_INDATE).Value) = Date Then
                            Dim wdiInv As Long
                            For wdiInv = 0 To 4
                                Dim qcInv As Long, dcInv As Long
                                qcInv = COL_QTY_MON + wdiInv * 2
                                dcInv = COL_DATE_MON + wdiInv * 2
                                Dim qvInv As Variant
                                qvInv = wsFInv.Cells(riInv, qcInv).Value
                                If IsNumeric(qvInv) And qvInv > 0 Then
                                    Dim dvInv As Variant
                                    dvInv = wsFInv.Cells(riInv, dcInv).Value
                                    If IsDate(dvInv) Then
                                        Dim okInv As Boolean
                                        okInv = WriteToInventoryBook( _
                                            factLabel, _
                                            CStr(wsFInv.Cells(riInv, COL_NAME).Value), _
                                            CLng(qvInv), _
                                            CDate(dvInv) _
                                        )
                                        If Not okInv Then invErrCount = invErrCount + 1
                                    End If
                                End If
                            Next wdiInv
                        End If
                    End If
                End If
            End If
        Next riInv
        CloseInventoryBookSession
        On Error GoTo ErrHandler
    End If
    ' --- 在庫転記ここまで ---
    
    Dim sentTime As String
    sentTime = "送信済 " & Format(Now, "yyyy/mm/dd hh:mm")
    MarkSentRowsForFactory factLabel, sentTime
    
    WriteLog LOG_ALL, "ExportPDFAndMail_Individual", factLabel & "工場 " & count & "件"
    Dim invMsgInd As String
    If invErrCount > 0 Then
        invMsgInd = vbCrLf & vbCrLf & "【警告】在庫ブック転記エラー " & invErrCount & "件" & vbCrLf & "転記エラーシートを確認してください。"
    Else
        invMsgInd = ""
    End If
    MsgBox factLabel & "工場 PDF生成・メール作成完了" & vbCrLf & vbCrLf & _
           "件数: " & count & "件" & vbCrLf & _
           "PDF: " & pdfPath & vbCrLf & vbCrLf & _
           "送信対象行を「" & sentTime & "」でロックしました。" & vbCrLf & _
           "Outlookでメール内容を確認して送信してください。" & invMsgInd, vbInformation
    Exit Sub
ErrHandler:
    On Error Resume Next
    CloseInventoryBookSession  ' 異常時の在庫ブック確実クローズ
    On Error GoTo 0
    WriteLog LOG_ERROR, "ExportPDFAndMail_Individual", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' ExportPDFAndMail_Batch (Private)
' 一括送信: 全工場分のPDFを順次生成→1メールに全添付
' 0件工場はスキップ+メール本文に「該当無し」明記
'==========================================================
Private Sub ExportPDFAndMail_Batch()
    On Error GoTo ErrHandler
    
    Dim wsHome As Worksheet, wsToday As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Set wsToday = GetSheetByCodeName("shToday")
    
    Dim pdfDir As String, mailTo As String, mailCC As String, subjTpl As String
    Dim honsha As String
    pdfDir = CStr(wsHome.Range(HOME_PDF_DIR).Value)
    mailTo = CStr(wsHome.Range(HOME_MAIL_TO).Value)
    mailCC = CStr(wsHome.Range(HOME_MAIL_CC).Value)
    subjTpl = CStr(wsHome.Range(HOME_MAIL_SUBJ).Value)
    honsha = CStr(wsHome.Range(HOME_HONSHA).Value)
    
    If Trim(pdfDir) = "" Or Trim(mailTo) = "" Then
        MsgBox "HOME!C30(宛先)とC33(PDF出力先)を設定してください", vbExclamation
        Exit Sub
    End If
    
    If Dir(pdfDir, vbDirectory) = "" Then
        MsgBox "PDF出力先フォルダが存在しません: " & pdfDir, vbCritical
        Exit Sub
    End If
    
    Dim sep As String
    sep = IIf(Right(pdfDir, 1) = "\", "", "\")
    Dim tsStr As String
    tsStr = Format(Now, "yyyymmdd_hhmmss")
    
    Dim factories As Variant
    factories = Array("AB", "C", "D", "D2F")
    
    Dim pdfPaths(1 To 4) As String
    Dim factCounts(1 To 4) As Long
    Dim totalCount As Long
    Dim factoriesWithData As Long
    totalCount = 0
    factoriesWithData = 0
    
    Dim i As Long
    For i = 1 To 4
        Dim factLabel As String
        factLabel = CStr(factories(i - 1))
        
        Dim cnt As Long
        cnt = BuildTodayOutput(factLabel)
        factCounts(i) = cnt
        
        If cnt > 0 Then
            Dim path As String
            path = pdfDir & sep & "材料発注書_" & factLabel & "_" & tsStr & ".pdf"
            wsToday.ExportAsFixedFormat Type:=xlTypePDF, Filename:=path, _
                Quality:=xlQualityStandard, IncludeDocProperties:=True, _
                IgnorePrintAreas:=False, OpenAfterPublish:=False
            pdfPaths(i) = path
            totalCount = totalCount + cnt
            factoriesWithData = factoriesWithData + 1
        Else
            pdfPaths(i) = ""
        End If
    Next i
    
    If totalCount = 0 Then
        MsgBox "全工場とも本日入力&未送信データがありません。", vbExclamation
        Exit Sub
    End If
    
    Dim subj As String
    subj = subjTpl
    subj = Replace(subj, "{YYYY/MM/DD}", Format(Date, "yyyy/mm/dd"))
    subj = Replace(subj, "{FACTORY}", "全工場(一括)")
    
    Dim breakdownText As String
    breakdownText = "【送付内訳】" & vbCrLf
    For i = 1 To 4
        Dim lbl As String
        lbl = CStr(factories(i - 1))
        If factCounts(i) > 0 Then
            Dim fname As String
            fname = Mid(pdfPaths(i), InStrRev(pdfPaths(i), "\") + 1)
            breakdownText = breakdownText & "・" & lbl & "工場: " & factCounts(i) & "件 (添付: " & fname & ")" & vbCrLf
        Else
            breakdownText = breakdownText & "・" & lbl & "工場: 該当データ無し" & vbCrLf
        End If
    Next i
    
    Dim olApp As Object, olMail As Object
    On Error Resume Next
    Set olApp = GetObject(, "Outlook.Application")
    If olApp Is Nothing Then Set olApp = CreateObject("Outlook.Application")
    On Error GoTo ErrHandler
    
    Set olMail = olApp.CreateItem(0)
    With olMail
        .To = mailTo
        If Trim(mailCC) <> "" Then .CC = mailCC
        .Subject = subj
        .Body = honsha & " 御中" & vbCrLf & vbCrLf & _
                "お世話になっております。" & vbCrLf & _
                "本日入力分の材料発注を一括で送付いたします。" & vbCrLf & _
                "PDF添付の通りご手配のほど宜しくお願い申し上げます。" & vbCrLf & vbCrLf & _
                breakdownText & vbCrLf & _
                "送信日時: " & Format(Now, "yyyy/mm/dd hh:mm") & vbCrLf & _
                "送信元: " & CStr(wsHome.Range(HOME_SENDER).Value) & vbCrLf & vbCrLf & _
                "--" & vbCrLf & _
                "材料発注書システム " & APP_VERSION
        For i = 1 To 4
            If pdfPaths(i) <> "" Then
                .Attachments.Add pdfPaths(i)
            End If
        Next i
        .Display
    End With
    
    ' --- 在庫ブック転記(v11.0.0) Batch ---
    ' project rules: メール作成成功後・MarkSentRowsForFactory呼出前
    Dim invErrBatch As Long
    invErrBatch = 0
    On Error Resume Next
    OpenInventoryBookSession
    Dim ibf As Long
    For ibf = 1 To 4
        If factCounts(ibf) > 0 Then
            Dim ibLabel As String
            ibLabel = CStr(factories(ibf - 1))
            Dim ibCode As String
            Select Case ibLabel
                Case "AB":  ibCode = "shFactoryAB"
                Case "C":   ibCode = "shFactoryC"
                Case "D":   ibCode = "shFactoryD"
                Case "D2F": ibCode = "shFactoryD2F"
            End Select
            Dim wsBatch As Worksheet
            Set wsBatch = GetSheetByCodeName(ibCode)
            If Not wsBatch Is Nothing Then
                Dim rBatch As Long
                For rBatch = DATA_START_ROW To DATA_END_ROW
                    If Trim(CStr(wsBatch.Cells(rBatch, COL_NAME).Value)) <> "" Then
                        ' COL_SENT空チェック: 既送信行除外(同日2回目実行時の重複転記防止)
                        If Trim(CStr(wsBatch.Cells(rBatch, COL_SENT).Value)) = "" Then
                            If IsDate(wsBatch.Cells(rBatch, COL_INDATE).Value) Then
                                If CDate(wsBatch.Cells(rBatch, COL_INDATE).Value) = Date Then
                                    Dim wdBatch As Long
                                    For wdBatch = 0 To 4
                                        Dim qBatch As Long, dBatch As Long
                                        qBatch = COL_QTY_MON + wdBatch * 2
                                        dBatch = COL_DATE_MON + wdBatch * 2
                                        Dim qvBatch As Variant
                                        qvBatch = wsBatch.Cells(rBatch, qBatch).Value
                                        If IsNumeric(qvBatch) And qvBatch > 0 Then
                                            Dim dvBatch As Variant
                                            dvBatch = wsBatch.Cells(rBatch, dBatch).Value
                                            If IsDate(dvBatch) Then
                                                Dim okBatch As Boolean
                                                okBatch = WriteToInventoryBook( _
                                                    ibLabel, _
                                                    CStr(wsBatch.Cells(rBatch, COL_NAME).Value), _
                                                    CLng(qvBatch), _
                                                    CDate(dvBatch) _
                                                )
                                                If Not okBatch Then invErrBatch = invErrBatch + 1
                                            End If
                                        End If
                                    Next wdBatch
                                End If
                            End If
                        End If
                    End If
                Next rBatch
            End If
        End If
    Next ibf
    CloseInventoryBookSession
    On Error GoTo ErrHandler
    ' --- 在庫転記ここまで ---
    
    Dim sentTime As String
    sentTime = "送信済 " & Format(Now, "yyyy/mm/dd hh:mm")
    
    For i = 1 To 4
        If factCounts(i) > 0 Then
            Dim dummy As Long
            dummy = BuildTodayOutput(CStr(factories(i - 1)))
            MarkSentRowsForFactory CStr(factories(i - 1)), sentTime
        End If
    Next i
    
    ' 当日出力シートを全工場ビューで再構築(ユーザー確認用)
    BuildTodayOutput "ALL"
    
    WriteLog LOG_ALL, "ExportPDFAndMail_Batch", "一括送信 " & factoriesWithData & "工場 計" & totalCount & "件"
    
    Dim resultMsg As String
    resultMsg = "一括送信用メール作成完了" & vbCrLf & vbCrLf & breakdownText & vbCrLf & _
                "合計: " & totalCount & "件 / " & factoriesWithData & "工場" & vbCrLf & vbCrLf & _
                "送信対象行を「" & sentTime & "」でロックしました。" & vbCrLf & _
                "Outlookでメール内容を確認して送信してください。"
    If invErrBatch > 0 Then
        resultMsg = resultMsg & vbCrLf & "【警告】在庫ブック転記エラー " & invErrBatch & "件 → 転記エラーシートを確認してください。"
    End If
    MsgBox resultMsg, vbInformation
    Exit Sub
ErrHandler:
    On Error Resume Next
    CloseInventoryBookSession  ' 異常時の在庫ブック確実クローズ
    On Error GoTo 0
    WriteLog LOG_ERROR, "ExportPDFAndMail_Batch", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' MarkSentRowsForFactory (Private)
' 当日出力シートのG列(ソース追跡)から指定工場の行のみロック
'==========================================================
Private Sub MarkSentRowsForFactory(factLabel As String, sentTime As String)
    On Error GoTo ErrHandler
    
    Dim wsHome As Worksheet, wsToday As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Set wsToday = GetSheetByCodeName("shToday")
    Dim pwd As String
    pwd = CStr(wsHome.Range(HOME_PWD).Value)
    
    Dim lastRow As Long
    lastRow = wsToday.Cells(wsToday.Rows.Count, 1).End(xlUp).Row
    If lastRow < 8 Then Exit Sub
    
    ' 工場CodeNameを決定
    Dim factCode As String
    Select Case factLabel
        Case "AB":  factCode = "shFactoryAB"
        Case "C":   factCode = "shFactoryC"
        Case "D":   factCode = "shFactoryD"
        Case "D2F": factCode = "shFactoryD2F"
    End Select
    
    Dim ws As Worksheet
    Set ws = GetSheetByCodeName(factCode)
    If ws Is Nothing Then Exit Sub
    
    On Error Resume Next
    ws.Unprotect Password:=pwd
    On Error GoTo ErrHandler
    
    ' 既処理の重複防止用
    Dim processedRows As String
    processedRows = ""
    
    Dim r As Long
    For r = 8 To lastRow
        Dim ref As String
        ref = CStr(wsToday.Cells(r, 7).Value)
        If InStr(ref, factCode & "!") > 0 Then
            Dim parts() As String
            parts = Split(ref, "!")
            If UBound(parts) >= 1 Then
                If IsNumeric(parts(1)) Then
                    Dim srcRow As Long
                    srcRow = CLng(parts(1))
                    
                    ' 同じ行を複数回処理しないように
                    If InStr(processedRows, "[" & srcRow & "]") = 0 Then
                        processedRows = processedRows & "[" & srcRow & "]"
                        
                        ws.Cells(srcRow, COL_SENT).Value = sentTime
                        ws.Cells(srcRow, COL_SENT).Font.Color = RGB(132, 60, 12)
                        ws.Cells(srcRow, COL_SENT).Font.Bold = True
                        
                        Dim cc As Long
                        For cc = 1 To COL_LAST
                            ws.Cells(srcRow, cc).Locked = True
                            ws.Cells(srcRow, cc).Interior.Color = RGB(217, 234, 211)
                        Next cc
                    End If
                End If
            End If
        End If
    Next r
    
    ws.Protect Password:=pwd, AllowFormattingCells:=True, _
               AllowFormattingColumns:=True, AllowFormattingRows:=True, _
               UserInterfaceOnly:=True
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "MarkSentRowsForFactory", Err.Description
End Sub


'==========================================================
' ArchiveOrders
'==========================================================
Public Sub ArchiveOrders()
    On Error GoTo ErrHandler
    
    If MsgBox("当週分を履歴へ退避します。よろしいですか?", vbQuestion + vbYesNo) <> vbYes Then Exit Sub
    
    Application.ScreenUpdating = False
    
    Dim wsHome As Worksheet, wsHist As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Set wsHist = GetSheetByCodeName("shHistory")
    If wsHist Is Nothing Then GoTo ErrHandler
    
    Dim pwd As String
    pwd = CStr(wsHome.Range(HOME_PWD).Value)
    
    Dim hRow As Long
    hRow = wsHist.Cells(wsHist.Rows.Count, 1).End(xlUp).Row + 1
    If hRow < 6 Then hRow = 6
    
    Dim factories As Variant
    factories = Array(Array("shFactoryAB", "AB"), _
                      Array("shFactoryC", "C"), _
                      Array("shFactoryD", "D"), _
                      Array("shFactoryD2F", "D2F"))
    
    Dim weekStart As Date
    weekStart = Date - Weekday(Date, vbMonday) + 1
    Dim opUser As String
    opUser = Environ("USERNAME")
    Dim moveCount As Long
    moveCount = 0
    
    Dim i As Long
    For i = LBound(factories) To UBound(factories)
        Dim ws As Worksheet
        Set ws = GetSheetByCodeName(CStr(factories(i)(0)))
        If Not ws Is Nothing Then
            On Error Resume Next
            ws.Unprotect Password:=pwd
            On Error GoTo ErrHandler
            
            Dim r As Long
            For r = DATA_START_ROW To DATA_END_ROW
                If Trim(CStr(ws.Cells(r, COL_NAME).Value)) <> "" Then
                    Dim wd As Long
                    For wd = 0 To 4
                        Dim qcol As Long, dcol As Long
                        qcol = COL_QTY_MON + wd * 2
                        dcol = COL_DATE_MON + wd * 2
                        
                        If IsNumeric(ws.Cells(r, qcol).Value) And ws.Cells(r, qcol).Value > 0 Then
                            wsHist.Cells(hRow, 1).Value = Now
                            wsHist.Cells(hRow, 1).NumberFormat = "yyyy/m/d hh:mm"
                            wsHist.Cells(hRow, 2).Value = weekStart
                            wsHist.Cells(hRow, 2).NumberFormat = "yyyy/m/d"
                            wsHist.Cells(hRow, 3).Value = factories(i)(1)
                            wsHist.Cells(hRow, 4).Value = ws.Cells(r, COL_NAME).Value
                            wsHist.Cells(hRow, 5).Value = ws.Cells(r, COL_CLASS).Value
                            wsHist.Cells(hRow, 6).Value = ws.Cells(r, COL_LOC).Value
                            wsHist.Cells(hRow, 7).Value = ws.Cells(r, COL_LEADTIME).Value
                            wsHist.Cells(hRow, 8).Value = ws.Cells(r, COL_NOTE).Value
                            wsHist.Cells(hRow, 9).Value = ws.Cells(r, qcol).Value
                            wsHist.Cells(hRow, 10).Value = ws.Cells(r, dcol).Value
                            wsHist.Cells(hRow, 10).NumberFormat = "yyyy/m/d"
                            wsHist.Cells(hRow, 11).Value = ws.Cells(r, COL_SENT).Value
                            wsHist.Cells(hRow, 12).Value = opUser
                            hRow = hRow + 1
                            moveCount = moveCount + 1
                        End If
                    Next wd
                    
                    Dim cc As Long
                    For cc = COL_QTY_MON To COL_DATE_FRI
                        ws.Cells(r, cc).ClearContents
                        ws.Cells(r, cc).Locked = False
                        ws.Cells(r, cc).Interior.ColorIndex = xlNone
                    Next cc
                    ws.Cells(r, COL_SENT).ClearContents
                    ws.Cells(r, COL_SENT).Interior.Color = RGB(242, 242, 242)
                    ws.Cells(r, COL_SENT).Font.Color = RGB(0, 0, 0)
                    ws.Cells(r, COL_SENT).Font.Bold = False
                    ws.Cells(r, COL_INDATE).ClearContents
                    ws.Cells(r, COL_INDATE).Interior.Color = RGB(242, 242, 242)
                    ws.Cells(r, COL_NAME).ClearContents
                    ws.Cells(r, COL_NAME).Locked = False
                    ws.Cells(r, COL_NAME).Interior.Color = RGB(255, 242, 204)
                End If
            Next r
            
            ws.Protect Password:=pwd, UserInterfaceOnly:=True
        End If
    Next i
    
    Application.ScreenUpdating = True
    WriteLog LOG_ALL, "ArchiveOrders", moveCount & "件を履歴へ退避"
    MsgBox moveCount & "件を履歴へ退避しました", vbInformation
    Exit Sub
ErrHandler:
    Application.ScreenUpdating = True
    WriteLog LOG_ERROR, "ArchiveOrders", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' LockSelectedRows
'==========================================================
Public Sub LockSelectedRows()
    On Error GoTo ErrHandler
    
    If TypeName(ActiveSheet) <> "Worksheet" Then Exit Sub
    
    Dim ws As Worksheet
    Set ws = ActiveSheet
    
    Dim cn As String
    cn = ws.CodeName
    If cn <> "shFactoryAB" And cn <> "shFactoryC" And _
       cn <> "shFactoryD" And cn <> "shFactoryD2F" Then
        MsgBox "工場シートで実行してください", vbExclamation
        Exit Sub
    End If
    
    Dim sel As Range
    Set sel = Selection
    
    Dim wsHome As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Dim pwd As String
    pwd = CStr(wsHome.Range(HOME_PWD).Value)
    
    On Error Resume Next
    ws.Unprotect Password:=pwd
    On Error GoTo ErrHandler
    
    Dim r As Range
    For Each r In sel.Rows
        Dim rowNum As Long
        rowNum = r.Row
        If rowNum >= DATA_START_ROW And rowNum <= DATA_END_ROW Then
            ws.Range(ws.Cells(rowNum, 1), ws.Cells(rowNum, COL_LAST)).Locked = True
            ws.Range(ws.Cells(rowNum, 1), ws.Cells(rowNum, COL_LAST)).Interior.Color = RGB(242, 242, 242)
        End If
    Next r
    
    ws.Protect Password:=pwd, AllowFormattingCells:=True, AllowFormattingColumns:=True, _
               AllowFormattingRows:=True, UserInterfaceOnly:=True
    
    WriteLog LOG_ALL, "LockSelectedRows", "シート=" & cn & " 行ロック実行"
    MsgBox "選択行をロックしました", vbInformation
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "LockSelectedRows", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' RebuildFactoryRows
'==========================================================
Public Sub RebuildFactoryRows()
    On Error GoTo ErrHandler
    
    If MsgBox("当該工場シートの全行をリセットします。続行?", vbQuestion + vbYesNo) <> vbYes Then Exit Sub
    
    Dim ws As Worksheet
    Set ws = ActiveSheet
    Dim cn As String
    cn = ws.CodeName
    If cn <> "shFactoryAB" And cn <> "shFactoryC" And _
       cn <> "shFactoryD" And cn <> "shFactoryD2F" Then
        MsgBox "工場シートで実行してください", vbExclamation
        Exit Sub
    End If
    
    Dim wsHome As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Dim pwd As String
    pwd = CStr(wsHome.Range(HOME_PWD).Value)
    
    On Error Resume Next
    ws.Unprotect Password:=pwd
    On Error GoTo ErrHandler
    
    Dim r As Long
    For r = DATA_START_ROW To DATA_END_ROW
        Dim cc As Long
        For cc = COL_INDATE To COL_LAST
            ws.Cells(r, cc).ClearContents
            ws.Cells(r, cc).Interior.ColorIndex = xlNone
        Next cc
        ws.Range(ws.Cells(r, 1), ws.Cells(r, COL_LAST)).Locked = False
        ws.Cells(r, COL_NO).Locked = True
        ws.Cells(r, COL_INDATE).Locked = True
        ws.Cells(r, COL_SENT).Locked = True
    Next r
    
    ws.Protect Password:=pwd, UserInterfaceOnly:=True
    
    WriteLog LOG_ALL, "RebuildFactoryRows", "シート=" & cn & " 全行リセット"
    MsgBox "リセット完了", vbInformation
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "RebuildFactoryRows", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' PinDetailRow / UnpinDetailRow
'==========================================================
Public Sub PinDetailRow()
    On Error GoTo ErrHandler
    Dim cl As Range
    Set cl = ActiveCell
    If cl.Row < DATA_START_ROW Or cl.Row > DATA_END_ROW Then
        MsgBox "データ行を選択してください", vbExclamation
        Exit Sub
    End If
    
    Dim cmt As String
    cmt = InputBox("ピン留めコメントを入力", "PinDetailRow")
    If Trim(cmt) = "" Then Exit Sub
    
    With cl.EntireRow.Cells(1, COL_NO)
        If .Comment Is Nothing Then
            .AddComment "PIN: " & cmt & vbLf & "by " & Environ("USERNAME") & " " & Format(Now, "yyyy/m/d hh:mm")
        Else
            .Comment.Text "PIN: " & cmt & vbLf & "by " & Environ("USERNAME") & " " & Format(Now, "yyyy/m/d hh:mm")
        End If
        .Interior.Color = RGB(255, 235, 156)
    End With
    
    WriteLog LOG_ALL, "PinDetailRow", "行" & cl.Row & " ピン留め"
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "PinDetailRow", Err.Description
End Sub

Public Sub UnpinDetailRow()
    On Error GoTo ErrHandler
    Dim cl As Range
    Set cl = ActiveCell
    With cl.EntireRow.Cells(1, COL_NO)
        If Not .Comment Is Nothing Then .Comment.Delete
        .Interior.Color = RGB(242, 242, 242)
    End With
    WriteLog LOG_ALL, "UnpinDetailRow", "行" & cl.Row & " ピン解除"
    Exit Sub
ErrHandler:
    WriteLog LOG_ERROR, "UnpinDetailRow", Err.Description
End Sub


'==========================================================
' ImportHolidaysCSV
'==========================================================
Public Sub ImportHolidaysCSV()
    On Error GoTo ErrHandler
    
    Dim fd As FileDialog
    Set fd = Application.FileDialog(msoFileDialogFilePicker)
    fd.Title = "休日マスタCSVを選択"
    fd.Filters.Clear
    fd.Filters.Add "CSV", "*.csv"
    If fd.Show <> -1 Then Exit Sub
    
    Dim path As String
    path = fd.SelectedItems(1)
    
    Dim wsH As Worksheet
    Set wsH = GetSheetByCodeName("shHoliday")
    
    Dim lastRow As Long
    lastRow = wsH.Cells(wsH.Rows.Count, 1).End(xlUp).Row
    If lastRow >= 6 Then
        wsH.Range("A6:F" & lastRow).Clear
    End If
    
    Dim fno As Integer
    fno = FreeFile
    Open path For Input As #fno
    
    Dim line As String, outRow As Long, isHeader As Boolean
    outRow = 6
    isHeader = True
    
    Do While Not EOF(fno)
        Line Input #fno, line
        If isHeader Then
            isHeader = False
        Else
            If Trim(line) <> "" Then
                Dim parts() As String
                parts = Split(line, ",")
                Dim c As Long
                For c = 0 To UBound(parts)
                    If c < 6 Then
                        Dim v As String
                        v = Trim(parts(c))
                        If (c = 0 Or c = 4) And IsDate(v) Then
                            wsH.Cells(outRow, c + 1).Value = CDate(v)
                            wsH.Cells(outRow, c + 1).NumberFormat = "yyyy/m/d (aaa)"
                        ElseIf c = 5 And IsNumeric(v) Then
                            wsH.Cells(outRow, c + 1).Value = CLng(v)
                        Else
                            wsH.Cells(outRow, c + 1).Value = v
                        End If
                    End If
                Next c
                outRow = outRow + 1
            End If
        End If
    Loop
    Close #fno
    
    WriteLog LOG_ALL, "ImportHolidaysCSV", (outRow - 6) & "件インポート"
    MsgBox (outRow - 6) & "件の休日をインポートしました", vbInformation
    Exit Sub
ErrHandler:
    On Error Resume Next
    Close #fno
    WriteLog LOG_ERROR, "ImportHolidaysCSV", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' SetupButtons
'==========================================================
Public Sub SetupButtons()
    On Error GoTo ErrHandler
    Application.ScreenUpdating = False
    
    Dim ws As Worksheet
    Set ws = GetSheetByCodeName("shHome")
    If ws Is Nothing Then GoTo ErrHandler
    
    Dim shp As Shape
    For Each shp In ws.Shapes
        If shp.Type = msoFormControl Or shp.Type = msoOLEControlObject Then
            shp.Delete
        End If
    Next shp
    
    Dim buttons As Variant
    buttons = Array( _
        Array(6, "週リフレッシュ", "RefreshWeek"), _
        Array(7, "全体集計更新", "RefreshSummary"), _
        Array(8, "入力検証", "ValidateAllInputs"), _
        Array(9, "当日入力分プレビュー", "GenerateTodayList"), _
        Array(10, "PDF出力&メール送信", "ExportPDFAndMail"), _
        Array(11, "発注確定(履歴退避)", "ArchiveOrders"), _
        Array(12, "行ロック", "LockSelectedRows"), _
        Array(13, "色覚配慮ON/OFF", "ToggleA11yMode"), _
        Array(14, "手動バックアップ", "ManualBackup"), _
        Array(15, "ログ表示切替", "ToggleLogSheet"), _
        Array(63, "在庫パス選択...", "SelectInventoryPath"), _
        Array(65, "接続テスト", "TestInventoryConnection") _
    )
    
    Dim i As Long
    For i = LBound(buttons) To UBound(buttons)
        Dim rng As Range
        Set rng = ws.Range("E" & buttons(i)(0) & ":G" & buttons(i)(0))
        Dim btn As Button
        Set btn = ws.Buttons.Add(rng.Left, rng.Top + 2, rng.Width, rng.Height - 4)
        btn.Caption = CStr(buttons(i)(1))
        btn.OnAction = CStr(buttons(i)(2))
        btn.Font.Name = "Yu Gothic UI"
        btn.Font.Size = 10
        btn.Font.Bold = True
    Next i
    
    Application.ScreenUpdating = True
    WriteLog LOG_ALL, "SetupButtons", UBound(buttons) - LBound(buttons) + 1 & "個のボタン配置"
    MsgBox "ボタン配置完了 (" & (UBound(buttons) - LBound(buttons) + 1) & "個)", vbInformation
    Exit Sub
ErrHandler:
    Application.ScreenUpdating = True
    WriteLog LOG_ERROR, "SetupButtons", Err.Description
    MsgBox "エラー: " & Err.Description, vbCritical
End Sub


'==========================================================
' ===== 共通ユーティリティ =====
'==========================================================

Public Function GetSheetByCodeName(cn As String) As Worksheet
    Dim ws As Worksheet
    For Each ws In ThisWorkbook.Worksheets
        If ws.CodeName = cn Then
            Set GetSheetByCodeName = ws
            Exit Function
        End If
    Next ws
    Set GetSheetByCodeName = Nothing
End Function

Public Function SafeNum(c As Range) As Double
    If IsNumeric(c.Value) And c.Value <> "" Then
        SafeNum = CDbl(c.Value)
    Else
        SafeNum = 0
    End If
End Function

Public Function WdLabel(wd As Long) As String
    Select Case wd
        Case 0: WdLabel = "月"
        Case 1: WdLabel = "火"
        Case 2: WdLabel = "水"
        Case 3: WdLabel = "木"
        Case 4: WdLabel = "金"
        Case Else: WdLabel = "?"
    End Select
End Function

Public Sub WriteLog(level As Long, macroName As String, msg As String)
    On Error Resume Next
    
    Dim wsHome As Worksheet, wsLog As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Set wsLog = GetSheetByCodeName("shLog")
    If wsLog Is Nothing Then Exit Sub
    
    Dim minLevel As Long
    If wsHome Is Nothing Then
        minLevel = LOG_ALL
    Else
        Dim v As Variant
        v = wsHome.Range(HOME_LOGLEVEL).Value
        If IsNumeric(v) Then minLevel = CLng(v) Else minLevel = LOG_ALL
    End If
    If level < minLevel Then Exit Sub
    
    Dim r As Long
    r = wsLog.Cells(wsLog.Rows.Count, 1).End(xlUp).Row + 1
    If r < 6 Then r = 6
    
    wsLog.Cells(r, 1).Value = Now
    wsLog.Cells(r, 1).NumberFormat = "yyyy/m/d hh:mm:ss"
    Select Case level
        Case LOG_ALL: wsLog.Cells(r, 2).Value = "INFO"
        Case LOG_WARN: wsLog.Cells(r, 2).Value = "WARN"
        Case LOG_ERROR: wsLog.Cells(r, 2).Value = "ERROR"
    End Select
    wsLog.Cells(r, 3).Value = macroName
    If wsHome Is Nothing Then
        wsLog.Cells(r, 4).Value = Environ("USERNAME")
    Else
        wsLog.Cells(r, 4).Value = Environ("USERNAME") & "/" & CStr(wsHome.Range(HOME_FACTORY).Value)
    End If
    wsLog.Cells(r, 5).Value = msg
End Sub

Public Function CheckDeliveryDate(dt As Date) As String
    ' 納期日が納入不可日かチェック
    ' 戻り値: 空文字=納入可能 / 理由文字列=納入不可
    
    ' 土日チェック
    Select Case Weekday(dt, vbMonday)
        Case 6: CheckDeliveryDate = "土曜日(本社管理課休業)" : Exit Function
        Case 7: CheckDeliveryDate = "日曜日(本社管理課休業)" : Exit Function
    End Select
    
    ' 休日マスタチェック
    On Error Resume Next
    Dim wsHol As Worksheet
    Set wsHol = GetSheetByCodeName("shHoliday")
    If wsHol Is Nothing Then
        CheckDeliveryDate = ""
        Exit Function
    End If
    
    Dim lastRow As Long
    lastRow = wsHol.Cells(wsHol.Rows.Count, 1).End(xlUp).Row
    If lastRow < 6 Then
        CheckDeliveryDate = ""
        Exit Function
    End If
    
    Dim r As Long
    For r = 6 To lastRow
        If IsDate(wsHol.Cells(r, 1).Value) Then
            If CDate(wsHol.Cells(r, 1).Value) = dt Then
                Dim hname As String, htype As String
                hname = CStr(wsHol.Cells(r, 2).Value)
                htype = CStr(wsHol.Cells(r, 3).Value)
                CheckDeliveryDate = htype & ": " & hname
                Exit Function
            End If
        End If
    Next r
    
    CheckDeliveryDate = ""
End Function


Public Sub CheckHolidayDeadline()
    On Error Resume Next
    
    Dim wsHome As Worksheet, wsHol As Worksheet
    Set wsHome = GetSheetByCodeName("shHome")
    Set wsHol = GetSheetByCodeName("shHoliday")
    If wsHol Is Nothing Or wsHome Is Nothing Then Exit Sub
    
    Dim warnDays As Long
    warnDays = CLng(wsHome.Range(HOME_HOL_WARN).Value)
    
    Dim r As Long, lastRow As Long
    lastRow = wsHol.Cells(wsHol.Rows.Count, 1).End(xlUp).Row
    
    Dim alerts As String
    Dim seenIds As String
    For r = 6 To lastRow
        Dim deadline As Variant
        deadline = wsHol.Cells(r, 5).Value
        Dim hid As String
        hid = CStr(wsHol.Cells(r, 4).Value)
        
        If IsDate(deadline) And hid <> "" Then
            If InStr(seenIds, "[" & hid & "]") = 0 Then
                seenIds = seenIds & "[" & hid & "]"
                Dim dl As Date
                dl = CDate(deadline)
                Dim diff As Long
                diff = dl - Date
                If diff >= 0 And diff <= warnDays Then
                    alerts = alerts & "・" & hid & ": 締切" & Format(dl, "yyyy/m/d (aaa)") & " (あと" & diff & "日)" & vbCrLf
                End If
            End If
        End If
    Next r
    
    If alerts <> "" Then
        WriteLog LOG_WARN, "CheckHolidayDeadline", "連休前締切警告"
        MsgBox "【連休前締切警告】" & vbCrLf & vbCrLf & alerts, vbExclamation
    End If
End Sub
